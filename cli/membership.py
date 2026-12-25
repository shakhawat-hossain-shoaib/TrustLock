"""Guarded topology changes for the local, full-mesh QBFT lab."""
import copy
import fcntl
import json
import os
import shutil
import socket
import subprocess
import time

import requests
import yaml
from eth_account import Account
from eth_keys import keys

from .policy import atomic, read_accounts
from .validator import limits, membership, node_address


def require(condition, message):
    if not condition:
        raise ValueError(message)


def checkpoint(rpc, ports):
    blocks = [membership(rpc, p) for p in ports]
    validators = blocks[0][1]
    heights = [int(b["number"], 16) for b, _ in blocks]
    require(all(v == validators for _, v in blocks), "Validator sets differ")
    require(max(heights) - min(heights) <= 2, "Wait for synchronization")
    number = hex(min(heights))
    hashes = {rpc(p, "eth_getBlockByNumber", [number, False])["hash"] for p in ports}
    require(len(hashes) == 1, "Ledger mismatch")
    return validators, number, hashes.pop()


def recover(rpc, ports, snapshot, peers, timeout=180):
    validators, number, digest = snapshot
    end = time.monotonic() + timeout
    while time.monotonic() < end:
        time.sleep(2)
        try:
            if any(int(rpc(p, "net_peerCount"), 16) < peers for p in ports):
                continue
            current, height, _ = checkpoint(rpc, ports)
            if current != validators or int(height, 16) <= int(number, 16):
                continue
            if all(rpc(p, "eth_getBlockByNumber", [number, False])["hash"] == digest
                   for p in ports):
                print("Verified", number, "through", height, flush=True)
                return
        except (requests.RequestException, ValueError):
            continue
    raise RuntimeError("Recovery timeout. Check status and the saved topology before proceeding.")


def safe_change(validators, target, adding):
    require((target in validators) != adding, "Already in requested membership state")
    updated = validators | {target} if adding else validators - {target}
    require(len(updated) >= 4, "Keep at least four validators")
    return updated


def vote(args, rpc, addresses, ports, snapshot):
    current, number, digest = snapshot
    adding = args.command == "add-validator"
    target = addresses[args.node - 1]
    updated = safe_change(current, target, adding)
    voters = [p for p, a in zip(ports, addresses) if a in current and a != target]
    if not args.lab:
        require(1 <= args.voter <= len(ports) and ports[args.voter-1] in voters,
                "Select an eligible voting validator")
        voters = [ports[args.voter-1]]
    pending = [rpc(p, "qbft_getPendingVotes") for p in ports]
    require(all(not v or v == {target: adding} for v in pending), "Review pending votes first")
    print("Local proposals from RPC ports", voters, "target", target, flush=True)
    proposed = []
    try:
        for port in voters:
            require(rpc(port, "qbft_proposeValidatorVote", [target, adding]), "Proposal refused")
            proposed.append(port)
        if not args.lab:
            return
        recover(rpc, ports, (updated, number, digest), len(ports)-1)
        print("Validators", len(updated), "quorum and fault tolerance", limits(len(updated)))
    finally:
        if args.lab:
            for port in proposed:
                if target in rpc(port, "qbft_getPendingVotes"):
                    rpc(port, "qbft_discardValidatorVote", [target])


def provision(root, compose, index, layout):
    ip = layout.ip(index)
    port = layout.base + index
    bridge = compose["name"] + "_besu-network"
    info = json.loads(subprocess.check_output(["docker", "network", "inspect", bridge]))[0]
    require(all(c["IPv4Address"].split("/")[0] != ip for c in info["Containers"].values()),
            "Next address is occupied")
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", port))
    name = f"node{index}"
    service = copy.deepcopy(compose["services"]["node1"])
    service["container_name"] = compose["name"] + "-" + name
    service["environment"]["BESU_P2P_HOST"] = ip
    service["networks"]["besu-network"]["ipv4_address"] = ip
    service["ports"] = [f"127.0.0.1:{port}:8545"]
    service["volumes"] = [v.replace("./nodes/node1/", f"./nodes/{name}/") for v in service["volumes"]]
    compose["services"][name] = service
    folder = root / "nodes" / name
    folder.mkdir(mode=0o700)
    data = folder / "data"
    data.mkdir(mode=0o700)
    identity = keys.PrivateKey(bytes(Account.create().key))
    with os.fdopen(os.open(data / "key", os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), "w") as out:
        out.write(identity.to_hex())
    (data / "key.pub").write_text(identity.public_key.to_hex())


def resize(args, api, settings, compose, plan, ports, snapshot):
    count = len(ports)
    adding = args.command == "add-node"
    size = count + (1 if adding else -1)
    root = api.NETWORK
    accounts = read_accounts(plan)
    require(all(m and env.get(api.NODE_FLAG) == "true" for _, env, _, m in plan),
            "Enable node permissions first")
    require(not any(api.rpc(p, "qbft_getPendingVotes") for p in ports), "Pending proposals")
    if adding:
        require(size <= 100, "Network size limit")
        provision(root, compose, size, api.LAYOUT)
    else:
        require(args.node == count and count in settings.get("observers", []),
                "Only the last dynamically provisioned observer can be retired")
        require(node_address(api.get_enodes(count)[-1]) not in snapshot[0], "Remove validator first")
        del compose["services"][f"node{count}"]
    peers = api.get_enodes(size)
    policy = "nodes-allowlist = " + json.dumps(peers, indent=4) + "\n"
    if accounts is not None:
        policy += "accounts-allowlist = " + json.dumps(accounts, indent=4) + "\n"
    changes = {}
    for i in range(size):
        data = root / "nodes" / f"node{i+1}" / "data"
        changes[data / "static-nodes.json"] = json.dumps(peers[:i]+peers[i+1:], indent=4)
        changes[data / "permissions_config.toml"] = policy
    settings["nodes"] = size
    ids = settings.setdefault("observers", [])
    if adding:
        ids.append(size)
    else:
        ids.remove(count)
    changes[root / "docker-compose.yml"] = yaml.safe_dump(compose, sort_keys=False)
    changes[root / "config/network.json"] = json.dumps(settings, indent=4)
    backup = root / "topology-backups" / str(time.time_ns())
    backup.mkdir(mode=0o700, parents=True)
    print("Backup", backup, flush=True)
    previous = {}
    try:
        for path, content in changes.items():
            require(not path.is_symlink(), "Unexpected configuration symlink")
            if path.exists():
                dest = backup / path.relative_to(root)
                dest.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(path, dest)
                previous[path] = dest
            else:
                path.touch(mode=0o600, exist_ok=False)
            atomic(path, content.encode())
        api.docker_command("config", "--quiet")
        api.permission_plan(size)
    except (Exception, KeyboardInterrupt):
        for path, dest in previous.items():
            atomic(path, dest.read_bytes())
        if adding:
            (root / "nodes" / f"node{size}").rename(backup / "unapplied")
        raise
    if not adding:
        subprocess.run(["docker", "stop", "-t", "60", f"{compose['name']}-node{count}"], check=True)
        (root / "nodes" / f"node{count}").rename(backup / "retired")
    active = ports[:size]
    for i in range(len(active)):
        before = checkpoint(api.rpc, active)
        api.docker_command("restart", f"node{i+1}")
        recover(api.rpc, active, before, len(active)-1)
    if adding:
        api.docker_command("up", "-d", "--no-deps", "--force-recreate", f"node{size}")
    recover(api.rpc, list(api.LAYOUT.ports(size)), snapshot, size-1, 600)


def change(args, api):
    with (api.NETWORK / ".policy.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        settings = json.loads((api.NETWORK / "config/network.json").read_text())
        count = settings["nodes"]
        _, compose, peers, plan = api.permission_plan(count)
        ports = list(api.LAYOUT.ports(count))
        addresses = [node_address(p) for p in peers]
        snapshot = checkpoint(api.rpc, ports)
        require(snapshot[0].issubset(addresses) and len(snapshot[0]) >= 4, "Unexpected membership")
        for port in ports:
            require(int(api.rpc(port, "eth_chainId"), 16) == settings["chainId"], "Chain mismatch")
            require(int(api.rpc(port, "net_peerCount"), 16) == count-1, "Require healthy full mesh")
        if args.command.endswith("-validator"):
            vote(args, api.rpc, addresses, ports, snapshot)
        else:
            resize(args, api, settings, compose, plan, ports, snapshot)
