"""Devnet-only token commands. Wallet decryption stays in ethers."""

import fcntl
import getpass
import json
import os
import subprocess
import sys

from .accounts import address, identities
from .policy import read_accounts

COMMANDS = ("transfer-token", "token-balance", "list-token-balances")


def register(commands):
    send = commands.add_parser(
        "transfer-token", help="Send simulated TLT once per recipient and amount"
    )
    send.add_argument("--to", required=True)
    send.add_argument("--amount", required=True)
    commands.add_parser("token-balance", help="Read an ERC-20 balance").add_argument(
        "to"
    )
    commands.add_parser(
        "list-token-balances", help="Read all development wallet balances"
    )


def request(args, wallets, allowed):
    data = {"command": args.command, "wallets": wallets, "allowed": allowed}
    if args.command != "list-token-balances":
        data["to"] = address(args.to)
    if args.command == "transfer-token":
        if (
            not allowed
            or wallets["deployer"] not in allowed
            or data["to"] not in allowed
        ):
            raise ValueError(
                "Both deployer and recipient must be allowed on every node"
            )
        if data["to"] == wallets["deployer"]:
            raise ValueError("Refusing self-transfer")
        data["amount"] = args.amount
    return data


def run(args, root, settings, plan):
    if (
        args.name != "devnet"
        or settings["chainId"] != 202613
        or settings.get("base", 9544) != 9544
    ):
        raise ValueError("Expected TrustLock devnet on chain 202613, port 9545")
    with (root / ".policy.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        data = request(
            args, identities(root), read_accounts(plan(settings["nodes"])[3])
        )
        if args.command == "transfer-token":
            secret = root / "wallet-password"
            if not secret.exists():
                if not sys.stdin.isatty():
                    raise ValueError(
                        "A private interactive terminal is required for the wallet password"
                    )
                data["password"] = getpass.getpass("Development keystore password: ")
            elif (
                secret.is_symlink()
                or not secret.is_file()
                or secret.stat().st_mode & 0o077
            ):
                raise ValueError("Expected a private wallet-password file")
        result = subprocess.run(
            ["node", "--import", "tsx", "scripts/distribution.ts"],
            check=False,
            cwd=root.parents[1] / "contracts",
            env={**os.environ, "LAB_ROOT": str(root)},
            input=json.dumps(data),
            text=True,
        )
        if result.returncode:
            raise SystemExit(result.returncode)
