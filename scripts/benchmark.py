"""Run only on dedicated benchfour / benchseven Besu projects."""

import argparse
import json
import math
import re
import statistics
import subprocess
import tomllib
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from time import monotonic as now
from time import sleep

import requests
import yaml
from eth_account import Account

root = Path(__file__).resolve().parents[1]
artifact = root / "contracts/artifacts/contracts/TrustLockToken.sol/TrustLockToken.json"


def wait(read, timeout=120):
    start = now()
    while now() - start < timeout:
        try:
            result = read()
            if result:
                return result
        except requests.RequestException:
            pass
        sleep(0.15)
    raise TimeoutError(read)


def account_policy(content, accounts):
    original = tomllib.loads(content)
    if not original.get("nodes-allowlist"):
        raise ValueError("Missing node allowlist")
    # Only replace single-line arrays written by this runner.
    cleaned = re.sub(r"(?m)^accounts-allowlist = \[[^\n]*\]$", "", content)
    updated = cleaned.rstrip() + "\naccounts-allowlist = " + json.dumps(accounts) + "\n"
    if tomllib.loads(updated) != {**original, "accounts-allowlist": accounts}:
        raise ValueError("Unexpected policy changes")
    return updated


def run(name):
    n = {"benchfour": 4, "benchseven": 7}[name]
    token = json.loads(artifact.read_text())["bytecode"]
    folder = root / "networks" / name
    cfg = json.loads((folder / "config/network.json").read_text())
    chain = 202620 + n
    if (cfg["nodes"], cfg["chainId"], cfg["blockTime"]) != (n, chain, 2):
        raise ValueError("Unexpected benchmark network")
    compose = yaml.safe_load((folder / "docker-compose.yml").read_text())
    if compose["name"] != "trustlock-" + name or list(compose["services"]) != [
        f"node{i}" for i in range(1, n + 1)
    ]:
        raise ValueError("Unexpected Compose project")
    names = [f"trustlock-{name}-node{i}" for i in range(1, n + 1)]
    if [v["container_name"] for v in compose["services"].values()] != names:
        raise ValueError("Unexpected containers")
    sender, receiver = Account.create(), Account.create()
    session = requests.Session()
    session.trust_env = False

    def rpc(method, *params, node=1):
        r = session.post(
            f"http://127.0.0.1:{cfg['base'] + node}",
            timeout=10,
            json={"jsonrpc": "2.0", "id": 1, "method": method, "params": params},
        )
        r.raise_for_status()
        data = r.json()
        if "error" in data:
            raise RuntimeError(data["error"]["message"][:150])
        return data["result"]

    def height(i=1):
        return int(rpc("eth_blockNumber", node=i), 16)

    def synced(h):
        blocks = [
            rpc("eth_getBlockByNumber", hex(h), False, node=i) for i in range(1, n + 1)
        ]
        return all(blocks) and len({b["hash"] for b in blocks}) == 1

    def sign(data, to=None):
        nonlocal nonce
        tx = {
            "chainId": chain,
            "gasPrice": 0,
            "nonce": nonce,
            "gas": 90000 if to else 2000000,
            "data": data,
        }
        if to:
            tx["to"] = bytes.fromhex(to[2:])
        nonce += 1
        return "0x" + sender.sign_transaction(tx).raw_transaction.hex()

    def stats():
        lines = subprocess.check_output(
            ["docker", "stats", "--no-stream", "--format", "{{json .}}", *names],
            text=True,
        )
        rows = [json.loads(line) for line in lines.splitlines()]
        if len(rows) != n:
            raise ValueError("Incomplete stats")

        def mib(s):
            v = s.split()[0]
            for unit, ratio in [("MiB", 1), ("GiB", 1024), ("KiB", 1 / 1024)]:
                if v.endswith(unit):
                    return float(v[:-3]) * ratio
            raise ValueError(v)

        return {
            "cpu": round(sum(float(r["CPUPerc"][:-1]) for r in rows), 2),
            "mib": round(sum(mib(r["MemUsage"]) for r in rows), 1),
        }

    def load(raw):
        latencies = []
        blocks = set()
        started = now()
        for offset in range(0, len(raw), 100):
            pending = {}
            for tx in raw[offset : offset + 100]:
                t = now()
                pending[rpc("eth_sendRawTransaction", tx)] = t

            def confirmed(pending=pending):
                for key in list(pending):
                    receipt = rpc("eth_getTransactionReceipt", key)
                    if not receipt:
                        break
                    if receipt["status"] != "0x1":
                        raise ValueError("Reverted transfer")
                    blocks.add(int(receipt["blockNumber"], 16))
                    latencies.append(now() - pending.pop(key))
                return not pending

            wait(confirmed)
        elapsed = now() - started
        if len(latencies) != len(raw):
            raise ValueError("Missing receipts")
        return {
            "count": len(raw),
            "seconds": round(elapsed, 3),
            "tps": round(len(raw) / elapsed, 2),
            "median": round(statistics.median(latencies), 3),
            "p95": round(sorted(latencies)[math.ceil(0.95 * len(raw)) - 1], 3),
            "blocks": sorted(blocks),
        }

    def docker(*args):
        subprocess.run(
            [
                "docker",
                "compose",
                "-f",
                str(folder / "docker-compose.yml"),
                "-f",
                str(folder / "account-mode.yml"),
                *args,
            ],
            check=True,
            stdout=subprocess.DEVNULL,
        )

    nonce = 0
    result = []
    address = None
    total = 0
    transfer = "0xa9059cbb" + receiver.address[2:].zfill(64) + f"{10**18:064x}"
    balance = "0x70a08231" + receiver.address[2:].zfill(64)
    for enabled in [False, True]:
        overrides = {}
        for node in compose["services"]:
            policy = folder / "nodes" / node / "data/permissions_config.toml"
            policy.write_text(
                account_policy(policy.read_text(), [sender.address, receiver.address])
            )
            overrides[node] = {
                "environment": {
                    "BESU_PERMISSIONS_ACCOUNTS_CONFIG_FILE_ENABLED": str(
                        enabled
                    ).lower()
                }
            }
        (folder / "account-mode.yml").write_text(
            yaml.safe_dump({"services": overrides})
        )
        try:
            docker("up", "-d")
            wait(lambda: all(height(i) > 0 for i in range(1, n + 1)))
            if (
                int(rpc("eth_chainId"), 16) != chain
                or len(rpc("qbft_getValidatorsByBlockNumber", "latest")) != n
            ):
                raise ValueError("Wrong chain or membership")
            h = height() + 2
            wait(lambda h=h: synced(h))
            if not address:
                tx = rpc("eth_sendRawTransaction", sign(token))
                address = wait(lambda tx=tx: rpc("eth_getTransactionReceipt", tx))[
                    "contractAddress"
                ]
                if not address:
                    raise ValueError("Deployment failed")
            print(name, enabled, address, flush=True)
            load([sign(transfer, address) for _ in range(5)])
            total += 5
            rows = []
            for size in [10, 50, 100, 500]:
                raw = [sign(transfer, address) for _ in range(size)]
                h = height()
                wait(lambda h=h: height() > h)
                with ThreadPoolExecutor(1) as pool:
                    sample = pool.submit(stats)
                    row = load(raw)
                    row.update(sample.result())
                total += size
                if (
                    int(rpc("eth_call", {"to": address, "data": balance}, "latest"), 16)
                    != total * 10**18
                ):
                    raise ValueError("Unexpected balance")
                wait(lambda row=row: synced(row["blocks"][-1]))
                rows.append(row)
                print(row, flush=True)
            docker("stop", "-t", "15", f"node{n}")
            h = height() + 3
            wait(lambda h=h: height() >= h)
            start = now()
            docker("start", f"node{n}")
            wait(lambda: rpc("eth_chainId", node=n))
            ready = now() - start
            wait(lambda h=h: synced(h))
            result.append(
                {
                    "validators": n,
                    "accounts": enabled,
                    "token": address,
                    "rows": rows,
                    "target": h,
                    "rpcSeconds": round(ready, 2),
                    "syncSeconds": round(now() - start, 2),
                }
            )
            (folder / "measurements.json").write_text(
                json.dumps(result, indent=2) + "\n"
            )
        finally:
            docker("stop", "-t", "15")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("projects", nargs="+", choices=["benchfour", "benchseven"])
    for project in parser.parse_args().projects:
        run(project)
