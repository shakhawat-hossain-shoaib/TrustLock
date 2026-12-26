"""RPC-derived network health and JSON Lines monitoring."""
import json
import time

import requests

from .membership import checkpoint
from .validator import limits, node_address


def report(layout, settings, peers, rpc):
    rows = []
    online = []
    for index, port in enumerate(layout.ports(settings["nodes"]), 1):
        row = {"node": index, "rpc": port, "address": node_address(peers[index-1])}
        try:
            if int(rpc(port, "eth_chainId"), 16) != settings["chainId"]:
                raise ValueError("Wrong chain")
            row.update(height=int(rpc(port, "eth_blockNumber"), 16),
                       peers=int(rpc(port, "net_peerCount"), 16), syncing=rpc(port, "eth_syncing"))
            online.append(port)
        except (requests.RequestException, ValueError) as exc:
            row["error"] = type(exc).__name__
        rows.append(row)
    result = {"time": int(time.time()), "network": layout.name, "chainId": settings["chainId"],
              "nodes": rows, "healthy": False}
    if not online:
        return result
    try:
        validators, number, digest = checkpoint(rpc, online)
        quorum, faults = limits(len(validators))
        block = rpc(online[0], "eth_getBlockByNumber", [number, False])
        age = time.time() - int(block["timestamp"], 16)
        active = sum(r["address"] in validators and r.get("syncing") is False and
                     r["peers"] >= quorum-1 for r in rows)
        result.update(block=int(number, 16), hash=digest, validators=len(validators),
                      active=active, quorum=quorum, faultTolerance=faults, ageSeconds=round(age, 1),
                      healthy=active >= quorum and len(online) == len(rows)
                      and all(r["syncing"] is False and r["peers"] == len(rows)-1 for r in rows)
                      and -5 <= age <= max(15, 5*settings["blockTime"]))
    except (requests.RequestException, ValueError) as exc:
        result["error"] = str(exc)
    return result


def run(command, layout, settings, peers, rpc):
    while True:
        result = report(layout, settings, peers, rpc)
        print(json.dumps(result), flush=True)
        if command != "monitor":
            if not result["healthy"]:
                raise SystemExit(1)
            return
        time.sleep(max(2, settings["blockTime"]))
