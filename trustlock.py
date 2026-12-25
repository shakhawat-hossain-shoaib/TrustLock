import argparse
import json
import os
import shutil
import subprocess
import yaml
import requests

from pathlib import Path
from rich.console import Console
from rich.table import Table

console = Console()

ROOT = Path(__file__).resolve().parent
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


def generate_peers(nodes):

    enodes = []

    for i in range(1, nodes + 1):

        path = NETWORK / "nodes" / f"node{i}" / "data" / "key.pub"

        public_key = path.read_text().strip().removeprefix("0x")

        if len(public_key) != 128:
            raise ValueError(f"Invalid public key for node{i}")

        ip = f"172.29.0.{10+i}"

        enode = f"enode://{public_key}@{ip}:30303"

        enodes.append(enode)

    for i in range(nodes):

        peers = [
            enodes[j]
            for j in range(nodes)
            if i != j
        ]

        path = (
            NETWORK / "nodes" /
            f"node{i+1}" / "data" / "static-nodes.json"
        )

        with open(path, "w") as file:
            json.dump(peers, file, indent=4)

    console.print("[green]Full mesh configuration created[/green]")


def generate_compose(nodes, chain_id):

    compose = {
        "name": "trustlock-devnet",
        "services": {},
        "networks": {
            "besu-network": {
                "driver": "bridge",
                "ipam": {
                    "config": [
                        {"subnet": "172.29.0.0/24"}
                    ]
                }
            }
        }
    }

    for i in range(1, nodes + 1):

        name = f"node{i}"
        ip = f"172.29.0.{10+i}"
        port = 9544 + i

        compose["services"][name] = {
            "image": BESU,
            "container_name": f"trustlock-devnet-{name}",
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

    settings = {
        "nodes": nodes,
        "chainId": chain_id,
        "blockTime": block_time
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
    port = 9544 + node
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
        "IP Address": f"172.29.0.{10 + node}",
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
        port = 9544 + i
        ip = f"172.29.0.{10 + i}"
        try:
            peers = int(rpc(port, "net_peerCount"), 16)
            block = int(rpc(port, "eth_blockNumber"), 16)
            table.add_row(f"Node {i}", ip, str(port), str(peers), str(block), "[green]ONLINE[/green]")
        except (requests.RequestException, ValueError, TypeError, KeyError):
            table.add_row(f"Node {i}", ip, str(port), "-", "-", "[red]UNAVAILABLE[/red]")
    console.print(table)


def main():
    parser = argparse.ArgumentParser(description="TrustLock Blockchain Network Manager")
    commands = parser.add_subparsers(dest="command", required=True)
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
    args = parser.parse_args()

    if args.command == "init":
        initialize(args.nodes, args.chain_id, args.block_time)
        return

    config = NETWORK / "config" / "network.json"
    if not config.is_file():
        parser.error(f"Missing {config}. Check the script location and network setup.")
    nodes = json.loads(config.read_text())["nodes"]
    if hasattr(args, "node") and not 1 <= args.node <= nodes:
        parser.error(f"Choose a node between 1 and {nodes}")

    if args.command in actions:
        docker_command(*actions[args.command])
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
    except (OSError, subprocess.CalledProcessError, RuntimeError, ValueError, KeyError, TypeError) as error:
        console.print(f"TrustLock error: {error}", style="red", markup=False)
        raise SystemExit(1)