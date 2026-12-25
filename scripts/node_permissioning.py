"""Run with python -m scripts.node_permissioning on the original seven-node lab."""
import json
import os
import re
import subprocess
import tempfile
import time
import tomllib

from trustlock import BESU, NETWORK, NODE_FLAG, permission_plan, rpc

BRIDGE = "trustlock-devnet_besu-network"
TARGET = "trustlock-devnet-node1"
PROBE = "trustlock-permission-probe"
IP = "172.29.0.18"
PORT = 9552


def docker(*args):
    return subprocess.check_output(["docker", *args], text=True, stderr=subprocess.STDOUT)


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def sample(port):
    return {
        "peers": int(rpc(port, "net_peerCount"), 16),
        "height": int(rpc(port, "eth_blockNumber"), 16),
        "syncing": rpc(port, "eth_syncing"),
    }


def ready(port):
    import requests
    for _ in range(90):
        try:
            if int(rpc(port, "eth_chainId"), 16) == 202613:
                return
        except (requests.RequestException, ValueError):
            pass
        time.sleep(1)
    raise RuntimeError(f"RPC unavailable or wrong chain on {port}")


def replace(path, content):
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as tmp:
        tmp.write(content)
    os.replace(tmp.name, path)


def observe(folder, stage, allowed):
    ready(9545)
    ready(PORT)
    start = sample(9546)
    rows = []
    for _ in range(45):
        time.sleep(2)
        row = [sample(PORT), sample(9545), sample(9546)]
        rows.append(row)
        (folder / f"{stage}.json").write_text(json.dumps(rows, indent=2))
        if len(rows) >= 10 and all(
            p["peers"] == int(allowed) and t["peers"] == 6 + int(allowed)
            for p, t, _ in rows[-10:]
        ):
            break
    else:
        raise RuntimeError(f"Unexpected peer counts during {stage}")
    print(stage, rows[0], rows[-1], flush=True)
    require(row[2]["height"] > start["height"], "Chain stalled")
    if not allowed:
        require(all(p["peers"] == 0 and p["height"] == row[0]["height"]
                    for p, _, _ in rows), "Unexpected synchronization")


def main():
    _, compose, peers, plan = permission_plan(7)
    bridge = json.loads(docker("network", "inspect", BRIDGE))[0]
    require(bridge["IPAM"]["Config"][0]["Subnet"] == "172.29.0.0/24"
            and len(bridge["Containers"]) == 7, "Unexpected bridge layout")
    for name, env, _, matches in plan:
        container = compose["services"][name]["container_name"]
        info = json.loads(docker("inspect", container))[0]
        require(matches and env[NODE_FLAG] == "true" and info["Id"] in bridge["Containers"]
                and NODE_FLAG + "=true" in info["Config"]["Env"]
                and sample(9544 + int(name[4:]))["peers"] == 6, "Check validator health")
    validators = rpc(9545, "qbft_getValidatorsByBlockNumber", ["latest"])
    require(len(validators) == 7, "Expected seven validators")
    policy = plan[0][2]
    original = policy.read_bytes()
    require(set(tomllib.loads(original.decode())) == {"nodes-allowlist"}, "Extra policy fields")
    folder = NETWORK / "experiments" / str(time.time_ns())
    folder.mkdir(mode=0o700, parents=True)
    print(folder, flush=True)
    (folder / "original.toml").write_bytes(original)
    data = folder / "data"
    data.mkdir(mode=0o700)
    (data / "static-nodes.json").write_text(json.dumps(peers[:1]))
    env = compose["services"]["node1"]["environment"].copy()
    del env[NODE_FLAG]
    env.update(BESU_P2P_HOST=IP, BESU_LOGGING="DEBUG", BESU_RPC_HTTP_API="ETH,NET,WEB3")
    flags = [arg for k, v in env.items() for arg in ("-e", f"{k}={v}")]
    cid = docker("run", "-d", "--name", f"{PROBE}-{folder.name}", "--network", BRIDGE, "--ip", IP,
                 "--user", f"{os.getuid()}:{os.getgid()}", "-p", f"127.0.0.1:{PORT}:8545",
                 "-v", f"{data}:/data", "-v", f"{NETWORK}/config:/config:ro",
                 *flags, BESU).strip()
    try:
        observe(folder, "denied", False)
        genesis = ["0x0", False]
        require(rpc(PORT, "eth_getBlockByNumber", genesis)["hash"] ==
                rpc(9545, "eth_getBlockByNumber", genesis)["hash"], "Genesis mismatch")
        key = re.search(r"enode://([0-9a-f]{128})@172\.29\.0\.18:30303", docker("logs", cid))
        require(key and all(key[1] not in peer for peer in peers), "Missing unique identity")
        extended = peers + [key[0]]
        require(policy.read_bytes() == original, "Policy changed")
        try:
            replace(policy, ("nodes-allowlist = " + json.dumps(extended)).encode())
            docker("restart", "-t", "60", TARGET)
            observe(folder, "admitted", True)
        finally:
            replace(policy, original)
            docker("restart", "-t", "60", TARGET)
        ready(9545)
        docker("restart", "-t", "60", cid)
        observe(folder, "revoked", False)
        require(policy.read_bytes() == original and sorted(validators) ==
                sorted(rpc(9545, "qbft_getValidatorsByBlockNumber", ["latest"])), "Check restoration")
    finally:
        docker("stop", "-t", "60", cid)
        (folder / "probe.log").write_text(docker("logs", cid))


if __name__ == "__main__":
    main()
