"""QBFT membership queries for generated networks."""
import json

import requests
from eth_keys import keys


def node_address(enode):
    public = bytes.fromhex(enode.split("@")[0].removeprefix("enode://"))
    return keys.PublicKey(public).to_address()


def limits(count):
    if count < 1:
        raise ValueError("Empty validator set")
    return (2 * count + 2) // 3, (count - 1) // 3


def membership(rpc, port):
    block = rpc(port, "eth_getBlockByNumber", ["latest", False])
    validators = rpc(port, "qbft_getValidatorsByBlockNumber", [block["number"]])
    return block, {v.lower() for v in validators}


def show(action, enodes, rpc, base=9544):
    nodes = {node_address(e): i for i, e in enumerate(enodes, 1)}
    if action == "pending-votes":
        failed = False
        for i in nodes.values():
            try:
                votes = rpc(base + i, "qbft_getPendingVotes")
                print(f"node{i}", json.dumps(votes, sort_keys=True))
            except (requests.RequestException, ValueError):
                failed = True
                print(f"node{i} unavailable")
        if failed:
            raise SystemExit(1)
        return
    for i in nodes.values():
        try:
            block, validators = membership(rpc, base + i)
            break
        except (requests.RequestException, ValueError):
            continue
    else:
        raise RuntimeError("No QBFT endpoint available")
    quorum, faults = limits(len(validators))
    print(f"node{i} block {int(block['number'], 16)} | validators {len(validators)} "
          f"| quorum {quorum} | tolerated faults {faults}")
    for addr in sorted(validators):
        label = f"node{nodes[addr]}" if addr in nodes else "external"
        print(label, addr, "validator")
    if action == "list-nodes":
        for addr in nodes.keys() - validators:
            print(f"node{nodes[addr]}", addr, "observer")
