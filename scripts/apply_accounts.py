"""Apply account policies one service at a time to the original devnet."""
import json
import subprocess
import time

import requests

from cli.policy import FLAG, read_accounts
from trustlock import docker_command, permission_plan, rpc


def height(port):
    return int(rpc(port, "eth_blockNumber"), 16)


def roll():
    _, compose, _, plan = permission_plan(7)
    if not read_accounts(plan):
        raise ValueError("Configure accounts first")
    ports = range(9545, 9552)
    validators = sorted(rpc(9545, "qbft_getValidatorsByBlockNumber", ["latest"]))
    if len(validators) != 7:
        raise ValueError("Expected seven validators")
    docker_command("config", "--quiet")
    for port, (name, _, _, _) in zip(ports, plan):
        if any(int(rpc(p, "net_peerCount"), 16) != 6 or
               int(rpc(p, "eth_chainId"), 16) != 202613 for p in ports):
            raise RuntimeError("Expected healthy seven-node mesh")
        block = hex(min(map(height, ports)))
        hashes = {rpc(p, "eth_getBlockByNumber", [block, False])["hash"] for p in ports}
        if len(hashes) != 1:
            raise RuntimeError("Inconsistent ledger")
        docker_command("up", "-d", "--no-deps", "--force-recreate", name)
        container = compose["services"][name]["container_name"]
        env = json.loads(subprocess.check_output(["docker", "inspect", container]))[0]["Config"]["Env"]
        if FLAG + "=true" not in env:
            raise RuntimeError("Missing runtime flag")
        for _ in range(90):
            time.sleep(2)
            try:
                if (height(port) > int(block, 16)
                        and all(int(rpc(p, "net_peerCount"), 16) == 6 for p in ports)
                        and sorted(rpc(port, "qbft_getValidatorsByBlockNumber", ["latest"])) == validators
                        and rpc(port, "eth_getBlockByNumber", [block, False])["hash"] in hashes):
                    print(name, height(port), flush=True)
                    break
            except (requests.RequestException, ValueError):
                continue
        else:
            raise RuntimeError(f"Recovery timeout on {name}")


if __name__ == "__main__":
    roll()
