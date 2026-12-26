import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import tomllib
from pathlib import Path

# Use the checkout's installed dependencies when invoked with system python3.
if __name__ == "__main__" and sys.prefix == sys.base_prefix:
    python = Path(__file__).resolve().parent / ".venv/bin/python"
    if python.is_file() and (python.parents[1] / "pyvenv.cfg").is_file():
        os.execv(python, [str(python), *sys.argv])

import requests
import yaml
from rich.console import Console
from rich.table import Table

from cli import tokens
from cli.accounts import create_wallets, identities
from cli.config import Layout, allocate, validate
from cli.membership import change
from cli.monitor import run
from cli.policy import manage
from cli.validator import show

console = Console()

ROOT = Path(__file__).resolve().parent
LAYOUT = Layout()
NETWORK = ROOT / "networks" / "devnet"
BESU = "hyperledger/besu:26.10.2"


def create_directories(nodes):

    NETWORK.mkdir(parents=True, mode=0o700)

    (NETWORK / "config").mkdir()

    for i in range(1, nodes + 1):

        path = NETWORK / "nodes" / f"node{i}" / "data"

        path.mkdir(parents=True, mode=0o700)

        console.print(f"[green]Created node{i}[/green]")


def generate_genesis(nodes, chain_id, block_time):

    config = {
        "genesis": {
            "config": {
                "chainId": chain_id,
                "berlinBlock": 0,
                "londonBlock": 0,
                "zeroBaseFee": True,
                "qbft": {
                    "blockperiodseconds": block_time,
                    "epochlength": 30000,
                    "requesttimeoutseconds": block_time * 2
                }
            },
            "nonce": "0x0",
            "timestamp": "0x0",
            "gasLimit": "0x1c9c380",
            "difficulty": "0x1",
            "mixHash": "0x63746963616c2062797a616e74696e65206661756c7420746f6c6572616e6365",
            "coinbase": "0x0000000000000000000000000000000000000000",
            "alloc": {}
        },
        "blockchain": {
            "nodes": {
                "generate": True,
                "count": nodes
            }
        }
    }

    path = NETWORK / "config" / "qbftConfigFile.json"

    with open(path, "w") as file:
        json.dump(config, file, indent=4)

    console.print("[green]QBFT configuration created[/green]")


def generate_keys(nodes):

    command = [
        "docker", "run", "--rm",
        "--user", f"{os.getuid()}:{os.getgid()}",
        "-v", f"{NETWORK}:/network",
        BESU,
        "operator",
        "generate-blockchain-config",
        "--config-file=/network/config/qbftConfigFile.json",
        "--to=/network/networkFiles",
        "--private-key-file-name=key"
    ]

    subprocess.run(command, check=True)

    keys = NETWORK / "networkFiles" / "keys"

    validators = sorted(
        path for path in keys.iterdir() if path.is_dir()
    )

    if len(validators) != nodes:
        raise RuntimeError("Invalid validator count")

    for i, validator in enumerate(validators, start=1):

        destination = NETWORK / "nodes" / f"node{i}" / "data"

        shutil.copy(validator / "key", destination / "key")
        shutil.copy(validator / "key.pub", destination / "key.pub")

        os.chmod(destination / "key", 0o600)
        os.chmod(validator / "key", 0o600)

        console.print(f"[green]Validator {i} assigned[/green]")

    shutil.copy(
        NETWORK / "networkFiles" / "genesis.json",
        NETWORK / "config" / "genesis.json"
    )


NODE_FLAG = "BESU_PERMISSIONS_NODES_CONFIG_FILE_ENABLED"


def get_enodes(nodes):
    enodes = []
    keys = set()
    for i in range(1, nodes + 1):
        path = NETWORK / "nodes" / f"node{i}" / "data" / "key.pub"
        key = path.read_text().strip().lower().removeprefix("0x")
        if not re.fullmatch("[0-9a-f]{128}", key) or key in keys:
            raise ValueError(f"Invalid or duplicate public key in {path}")
        keys.add(key)
        enodes.append(f"enode://{key}@{LAYOUT.ip(i)}:30303")
    return enodes


def generate_peers(nodes):
    enodes = get_enodes(nodes)
    for i in range(nodes):
        path = NETWORK / "nodes" / f"node{i+1}" / "data" / "static-nodes.json"
        path.write_text(json.dumps(enodes[:i] + enodes[i+1:], indent=4))
    console.print("[green]Full mesh configuration created[/green]")


def permission_plan(nodes):
    compose_file = NETWORK / "docker-compose.yml"
    compose = yaml.safe_load(compose_file.read_text())
    services = compose["services"]
    expected = {f"node{i}" for i in range(1, nodes + 1)}
    if set(services) != expected:
        raise ValueError("Compose services differ from network.json. Check your devnet.")
    enodes = get_enodes(nodes)
    plan = []
    for i in range(1, nodes + 1):
        name = f"node{i}"
        service = services[name]
        env = service["environment"]
        folder = NETWORK / "nodes" / name / "data"
        if (env.get("BESU_P2P_HOST") != LAYOUT.ip(i)
                or str(env.get("BESU_P2P_PORT")) != "30303"
                or env.get("BESU_DATA_PATH") != "/data"
                or f"./nodes/{name}/data:/data" not in service["volumes"]):
            raise ValueError(f"Unexpected network or mount settings for {name}")
        static = json.loads((folder / "static-nodes.json").read_text())
        if sorted(static) != sorted(enodes[:i-1] + enodes[i:]):
            raise ValueError(f"{name} static peers do not match the validator public keys")
        path = folder / "permissions_config.toml"
        if path.is_symlink():
            raise ValueError(f"Refusing symlink: {path}")
        matches = False
        if path.exists():
            policy = tomllib.loads(path.read_text())
            allowed = policy.get("nodes-allowlist")
            if not isinstance(allowed, list) or sorted(allowed) != sorted(enodes):
                raise ValueError(f"Existing policy differs at {path}. Review it manually.")
            matches = True
        plan.append((name, env, path, matches))
    return compose_file, compose, enodes, plan


def permissions(nodes, mode, *, fresh=False):
    compose_file, compose, enodes, plan = permission_plan(nodes)
    enabled = lambda env: str(env.get(NODE_FLAG, "")).lower() == "true"
    if mode == "status":
        table = Table(title="Node permissions on disk")
        for column in ("Service", "Compose flag", "Allowed peers"):
            table.add_column(column)
        for name, env, path, matches in plan:
            table.add_row(name, "ON" if enabled(env) else "OFF",
                          str(len(enodes)) if matches else "Missing file")
        console.print(table)
        return all(enabled(env) and matches for _, env, _, matches in plan)

    changes = {path: "nodes-allowlist = " + json.dumps(enodes, indent=4) + "\n"
               for _, _, path, matches in plan if not matches}
    if any(not enabled(env) for _, env, _, _ in plan):
        for _, env, _, _ in plan:
            env[NODE_FLAG] = "true"
        changes[compose_file] = yaml.safe_dump(compose, sort_keys=False)
    if not changes:
        console.print("All node allowlists and Compose settings already match.")
        return True
    if not fresh:
        backup = NETWORK / "permission-backups" / str(time.time_ns())
        backup.mkdir(parents=True, mode=0o700)
        shutil.copy2(compose_file, backup / compose_file.name)
        console.print(f"Compose backup: {backup / compose_file.name}", markup=False)
    previous = {}
    try:
        for path, content in changes.items():
            previous[path] = path.read_bytes() if path.exists() else None
            with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as tmp:
                tmp.write(content.encode())
            os.replace(tmp.name, path)
        docker_command("config", "--quiet")
    except (Exception, KeyboardInterrupt):
        for path, data in reversed(list(previous.items())):
            if data is None:
                path.unlink(missing_ok=True)
            else:
                path.write_bytes(data)
        raise
    console.print(f"Configured {nodes} node allowlists. Run python3 trustlock.py start to apply.")
    return True


def generate_compose(nodes, chain_id):

    compose = {
        "name": f"trustlock-{LAYOUT.name}",
        "services": {},
        "networks": {
            "besu-network": {
                "driver": "bridge",
                "ipam": {
                    "config": [
                        {"subnet": LAYOUT.subnet}
                    ]
                }
            }
        }
    }

    for i in range(1, nodes + 1):

        name = f"node{i}"
        ip = LAYOUT.ip(i)
        port = LAYOUT.base + i

        compose["services"][name] = {
            "image": BESU,
            "container_name": f"trustlock-{LAYOUT.name}-{name}",
            "user": f"{os.getuid()}:{os.getgid()}",
            "restart": "unless-stopped",
            "environment": {
                "JAVA_OPTS": "-Xms128m -Xmx768m -Duser.home=/data",
                "BESU_DATA_PATH": "/data",
                "BESU_GENESIS_FILE": "/config/genesis.json",
                "BESU_NETWORK_ID": str(chain_id),
                "BESU_SYNC_MODE": "FULL",
                "BESU_P2P_HOST": ip,
                "BESU_P2P_PORT": "30303",
                "BESU_NAT_METHOD": "NONE",
                "BESU_DISCOVERY_ENABLED": "false",
                "BESU_RPC_HTTP_ENABLED": "true",
                "BESU_RPC_HTTP_HOST": "0.0.0.0",
                "BESU_RPC_HTTP_PORT": "8545",
                "BESU_RPC_HTTP_API": "ETH,NET,WEB3,QBFT",
                "BESU_HOST_ALLOWLIST": "localhost,127.0.0.1",
                "BESU_MIN_GAS_PRICE": "0"
            },
            "volumes": [
                f"./nodes/{name}/data:/data",
                "./config:/config:ro"
            ],
            "ports": [
                f"127.0.0.1:{port}:8545"
            ],
            "networks": {
                "besu-network": {
                    "ipv4_address": ip
                }
            }
        }

    with open(NETWORK / "docker-compose.yml", "w") as file:
        yaml.safe_dump(compose, file, sort_keys=False)

    console.print("[green]Docker Compose generated[/green]")


def initialize(nodes, chain_id, block_time):

    if nodes < 4 or nodes > 100:
        console.print("[red]Choose between 4 and 100 nodes[/red]")
        return

    if chain_id <= 0 or block_time < 1:
        console.print("[red]Invalid network parameters[/red]")
        return

    if NETWORK.exists():
        console.print("[red]Network directory already exists[/red]")
        return

    create_directories(nodes)
    generate_genesis(nodes, chain_id, block_time)
    generate_keys(nodes)
    generate_peers(nodes)
    generate_compose(nodes, chain_id)
    permissions(nodes, "nodes", fresh=True)

    settings = {
        "nodes": nodes,
        "chainId": chain_id,
        "blockTime": block_time, "prefix": LAYOUT.prefix, "base": LAYOUT.base
    }

    with open(NETWORK / "config" / "network.json", "w") as file:
        json.dump(settings, file, indent=4)

    console.print("\n[bold green]Network initialized[/bold green]")


def docker_command(*args):

    subprocess.run(
        ["docker", "compose", *args],
        cwd=NETWORK,
        check=True
    )


def manage_node(action, node):
    docker_command(action, f"node{node}")
    console.print(f"[green]Node {node} · {action} command completed[/green]")


def rpc(port, method, params=None):
    response = requests.post(
        f"http://127.0.0.1:{port}",
        json={"jsonrpc": "2.0", "method": method, "params": params or [], "id": 1},
        timeout=3,
    )
    response.raise_for_status()
    data = response.json()
    if not isinstance(data, dict) or data.get("result") is None:
        message = data.get("error", "Missing result") if isinstance(data, dict) else "Invalid response"
        raise ValueError(f"{method} failed: {message}")
    return data["result"]


def inspect_node(node):
    port = LAYOUT.base + node
    chain = int(rpc(port, "eth_chainId"), 16)
    peers = int(rpc(port, "net_peerCount"), 16)
    version = rpc(port, "web3_clientVersion")
    syncing = rpc(port, "eth_syncing")
    block = rpc(port, "eth_getBlockByNumber", ["latest", False])
    validators = rpc(port, "qbft_getValidatorsByBlockNumber", [block["number"]])

    table = Table(title=f"TrustLock Node {node}")
    table.add_column("Property", style="cyan")
    table.add_column("Value", overflow="fold")
    fields = {
        "IP Address": LAYOUT.ip(node),
        "RPC Port": port,
        "Chain ID": chain,
        "Connected Peers": peers,
        "Block Height": int(block["number"], 16),
        "Validators": len(validators),
        "Syncing": syncing,
        "Client Version": version,
        "Latest Block Hash": block["hash"],
        "Parent Hash": block["parentHash"],
        "Transactions": len(block["transactions"]),
        "Gas Used": int(block["gasUsed"], 16),
    }
    for key, value in fields.items():
        table.add_row(key, str(value))
    console.print(table)


def status(nodes):
    table = Table(title="TrustLock Blockchain Network")
    for column in ("Node", "IP Address", "RPC", "Peers", "Block", "Status"):
        table.add_column(column)

    for i in range(1, nodes + 1):
        port = LAYOUT.base + i
        ip = LAYOUT.ip(i)
        try:
            peers = int(rpc(port, "net_peerCount"), 16)
            block = int(rpc(port, "eth_blockNumber"), 16)
            table.add_row(f"Node {i}", ip, str(port), str(peers), str(block), "[green]ONLINE[/green]")
        except (requests.RequestException, ValueError, TypeError, KeyError):
            table.add_row(f"Node {i}", ip, str(port), "-", "-", "[red]UNAVAILABLE[/red]")
    console.print(table)


def main():
    global NETWORK, LAYOUT
    parser = argparse.ArgumentParser(description="TrustLock Blockchain Network Manager")
    commands = parser.add_subparsers(dest="command", required=True)
    tokens.register(commands)
    init = commands.add_parser("init", help="Create a fresh development network")
    init.add_argument("--nodes", type=int, default=4)
    init.add_argument("--chain-id", type=int, default=202613)
    init.add_argument("--block-time", type=int, default=2)

    actions = {"start": ("up", "-d"), "stop": ("stop",), "restart": ("restart",)}
    for action in actions:
        commands.add_parser(action, help=f"{action.capitalize()} the whole network")
        single = commands.add_parser(f"{action}-node", help=f"{action.capitalize()} one existing container")
        single.add_argument("node", type=int)

    commands.add_parser("status", help="Show RPC availability, peers and height")
    logs = commands.add_parser("logs", help="Follow logs for a single node")
    logs.add_argument("--node", type=int, required=True)
    inspect = commands.add_parser("inspect-node", help="Show node and latest block details")
    inspect.add_argument("node", type=int)
    commands.add_parser("create-wallets", help="Create six local encrypted lab wallets")
    commands.add_parser("list-accounts", help="List configured senders")
    for action in ("allow-account", "remove-account", "check-account"):
        commands.add_parser(action, help=action.replace("-", " ")).add_argument("address")
    for cmd in ("list-nodes", "list-validators", "pending-votes"):
        commands.add_parser(cmd, help=cmd.replace("-", " "))
    commands.add_parser("add-node", help="Provision and synchronize an observer")
    commands.add_parser("remove-node", help="Retire the newest observer").add_argument("node", type=int)
    for cmd in ("add-validator", "remove-validator"):
        operation = commands.add_parser(cmd, help="Submit a QBFT membership proposal")
        operation.add_argument("node", type=int)
        voters = operation.add_mutually_exclusive_group(required=True)
        voters.add_argument("--voter", type=int, help="Propose from this validator only")
        voters.add_argument("--lab", action="store_true", help="Coordinate all eligible local votes")
    perms = commands.add_parser("permissions", help="Manage local Besu node permissioning")
    flags = perms.add_mutually_exclusive_group(required=True)
    flags.add_argument("--accounts", dest="mode", action="store_const", const="accounts")
    flags.add_argument("--nodes", dest="mode", action="store_const", const="nodes",
                       help="Configure allowlists for every generated node")
    flags.add_argument("--status", dest="mode", action="store_const", const="status",
                       help="Verify saved allowlists and Compose flags")
    diagnostics = ("health", "verify-ledger", "monitor", "export")
    for command in diagnostics:
        commands.add_parser(command, help="Report network state as JSON")
    for sub in commands.choices.values():
        sub.add_argument("--name", default="devnet", help="Network name")
    args = parser.parse_args()
    LAYOUT = Layout(args.name)
    NETWORK = ROOT / "networks" / args.name
    if NETWORK.is_symlink():
        parser.error("Refusing a symlink network directory")

    if args.command == "init":
        if NETWORK.exists() or not 4 <= args.nodes <= 100 or min(args.chain_id, args.block_time) < 1:
            parser.error("Choose a new network, 4–100 nodes and positive chain ID and block time")
        LAYOUT = allocate(NETWORK.parent, args.name, args.nodes)
        initialize(args.nodes, args.chain_id, args.block_time)
        return

    config = NETWORK / "config" / "network.json"
    if not config.is_file():
        parser.error(f"Missing {config}. Check the script location and network setup.")
    settings = json.loads(config.read_text())
    nodes = settings["nodes"]
    LAYOUT = Layout(args.name, settings.get("prefix", "172.29.0"), settings.get("base", 9544))
    if args.command not in ("stop", "logs", "stop-node"):
        validate(NETWORK, settings, LAYOUT, yaml.safe_load((NETWORK / "docker-compose.yml").read_text()))
    if args.command in tokens.COMMANDS:
        tokens.run(args, NETWORK, settings, permission_plan)
        return
    if args.command in diagnostics:
        run(args.command, LAYOUT, settings, get_enodes(nodes), rpc)
        return
    if hasattr(args, "node") and not 1 <= args.node <= nodes:
        parser.error(f"Choose a node between 1 and {nodes}")

    if args.command in ("add-node", "remove-node", "add-validator", "remove-validator"):
        change(args, sys.modules[__name__])
        return
    if args.command == "create-wallets":
        create_wallets(NETWORK)
        console.print("Created encrypted wallets for", ", ".join(identities(NETWORK)))
        return
    if args.command in ("list-nodes", "list-validators", "pending-votes"):
        show(args.command, get_enodes(nodes), rpc, LAYOUT.base)
        return
    if args.command in actions:
        docker_command(*actions[args.command])
    elif args.command == "permissions" or args.command.endswith(("-account", "-accounts")):
        action = getattr(args, "mode", args.command)
        if action in ("status", "nodes") and not permissions(nodes, action):
            raise SystemExit(1)
        if action != "nodes":
            manage(NETWORK, lambda: permission_plan(nodes), docker_command, action,
                   getattr(args, "address", None))
    elif args.command == "status":
        status(nodes)
    elif args.command == "logs":
        docker_command("logs", "-f", f"node{args.node}")
    elif args.command == "inspect-node":
        inspect_node(args.node)
    else:
        manage_node(args.command.split("-")[0], args.node)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        raise SystemExit(130)
    except (requests.RequestException, OSError, subprocess.CalledProcessError, RuntimeError, ValueError, KeyError, TypeError) as error:
        console.print(f"TrustLock error: {error}", style="red", markup=False)
        raise SystemExit(1)
