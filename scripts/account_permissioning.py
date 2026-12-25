"""Submit zero-value self-transfers signed by isolated lab wallets."""
import json
import time

import requests
from eth_account import Account

from cli.accounts import identities
from trustlock import NETWORK, rpc


def signed(role, port):
    if int(rpc(port, "eth_chainId"), 16) != 202613:
        raise ValueError("Wrong development chain")
    wallet = NETWORK / "wallets" / f"{role}.json"
    password = (NETWORK / "wallet-password").read_text()
    signer = Account.from_key(Account.decrypt(json.loads(wallet.read_text()), password))
    if signer.address != identities(NETWORK)[role]:
        raise ValueError("Keystore address mismatch")
    nonce = int(rpc(port, "eth_getTransactionCount", [signer.address, "pending"]), 16)
    tx = signer.sign_transaction({
        "chainId": 202613, "gasPrice": 0, "gas": 21000,
        "nonce": nonce, "to": signer.address, "value": 0,
    })
    return "0x" + tx.raw_transaction.hex().removeprefix("0x")


def submit(role, allowed, port=9545):
    raw = signed(role, port)
    response = requests.post(f"http://127.0.0.1:{port}", timeout=10, json={
        "jsonrpc": "2.0", "id": 1, "method": "eth_sendRawTransaction", "params": [raw]})
    result = response.json()
    if not allowed:
        error = result.get("error", {})
        print(port, role, error.get("code"), error.get("message", "")[:100], flush=True)
        if error.get("code") != -32007 or "Sender account not authorized" not in error.get("message", ""):
            raise RuntimeError("Expected a permission denial")
        return
    if "result" not in result:
        raise RuntimeError(result.get("error", {}).get("message"))
    for _ in range(30):
        time.sleep(1)
        try:
            receipt = rpc(port, "eth_getTransactionReceipt", [result["result"]])
        except ValueError:
            continue
        if int(receipt["status"], 16) != 1:
            raise RuntimeError("Transaction failed")
        print(port, role, int(receipt["blockNumber"], 16), result["result"], flush=True)
        return
    raise RuntimeError("Receipt timeout")


if __name__ == "__main__":
    submit("buyer", True)
    for endpoint in range(9545, 9552):
        submit("unauthorized", False, endpoint)
