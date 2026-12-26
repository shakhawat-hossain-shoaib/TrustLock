"""Verify the release and refund fixtures on a fresh two-agreement CI lab."""

import os

import requests


def verify():
    port = int(os.getenv("APP_PORT", "8080"))

    def get(path):
        response = requests.get(f"http://127.0.0.1:{port}/api/{path}", timeout=10)
        response.raise_for_status()
        return response.json()

    stats = get("network/stats")
    if stats["locked"] != "0" or get("escrows")["count"] != 2:
        raise ValueError("Expected two settled agreements")
    for number, states, recipient in [(1, "01235", "seller"), (2, "012346", "buyer")]:
        path = f"escrows/{number}"
        agreement = get(path)
        events = get(path + "/history")
        transitions = [
            e["payload"]["state"] for e in events if e["kind"] == "Transition"
        ]
        if transitions != list(states) or agreement["state"] != states[-1]:
            raise ValueError(f"Unexpected state history for {number}")
        (paid,) = [e for e in events if e["kind"] == "Paid"]
        payload = paid["payload"]
        receipt = get("network/transactions/" + paid["tx"])["receipt"]
        if (
            payload["amount"] != str(10**18)
            or payload["recipient"] != agreement[recipient]
            or receipt["status"] != 1
            or receipt["blockNumber"] != paid["block"]
            or stats["indexed"] < paid["block"]
        ):
            raise ValueError(f"Unexpected settlement for {number}")
        print(number, recipient, paid["block"], paid["tx"])


if __name__ == "__main__":
    verify()
