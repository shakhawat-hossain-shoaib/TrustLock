"""Application identities for simulated local payments."""
import json
import os
import secrets
import tempfile
from pathlib import Path

from eth_account import Account
from eth_utils import is_checksum_address, is_hex_address, to_checksum_address

ROLES = ("deployer", "buyer", "seller", "arbitrator", "auditor", "unauthorized")


def address(value):
    if not isinstance(value, str) or not value.startswith("0x") or not is_hex_address(value):
        raise ValueError("Expected a 20-byte 0x address")
    if value[2:] != value[2:].lower() and value[2:] != value[2:].upper() and not is_checksum_address(value):
        raise ValueError("Invalid address checksum")
    if int(value, 16) == 0:
        raise ValueError("Zero address")
    return to_checksum_address(value)


def create_wallets(network):
    wallets = network / "wallets"
    secret = network / "wallet-password"
    if wallets.exists() or secret.exists():
        raise ValueError("Wallet material already exists")
    password = secrets.token_urlsafe(32)
    with tempfile.TemporaryDirectory(dir=network) as tmp:
        folder = Path(tmp)
        for role in ROLES:
            account = Account.create()
            encrypted = Account.encrypt(account.key, password)
            if Account.decrypt(encrypted, password) != account.key:
                raise RuntimeError("Keystore verification failed")
            path = folder / f"{role}.json"
            path.write_text(json.dumps(encrypted))
            path.chmod(0o600)
        with os.fdopen(os.open(secret, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), "w") as out:
            out.write(password)
        folder.rename(wallets)


def identities(network):
    result = {}
    for role in ROLES:
        path = network / "wallets" / f"{role}.json"
        result[role] = address("0x" + json.loads(path.read_text())["address"].removeprefix("0x"))
    if len(set(result.values())) != len(ROLES):
        raise ValueError("Duplicate application identity")
    return result
