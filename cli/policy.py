"""Consistent account policy changes for generated local networks."""
import fcntl
import json
import os
import shutil
import tempfile
import time
import tomllib

import yaml

from .accounts import address, identities

FLAG = "BESU_PERMISSIONS_ACCOUNTS_CONFIG_FILE_ENABLED"
ACCOUNTS = "accounts-allowlist"
NODES = "nodes-allowlist"


def read_accounts(plan):
    policies = []
    for name, env, path, matches in plan:
        policy = tomllib.loads(path.read_text()) if matches else {}
        if set(policy) - {NODES, ACCOUNTS}:
            raise ValueError(f"Unknown policy fields on {name}")
        raw = policy.get(ACCOUNTS)
        if raw is not None and not isinstance(raw, list):
            raise ValueError("Expected account list")
        entries = sorted(address(a) for a in raw or [])
        if len(set(entries)) != len(entries):
            raise ValueError("Duplicate account")
        enabled = str(env.get(FLAG, "false")).lower() == "true"
        if enabled != (raw is not None):
            raise ValueError(f"Account flag and file disagree on {name}")
        policies.append(entries if enabled else None)
    if any(p != policies[0] for p in policies):
        raise ValueError("Account policies differ across nodes")
    return policies[0]


def atomic(path, data):
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as tmp:
        tmp.write(data)
        os.fchmod(tmp.fileno(), path.stat().st_mode & 0o777)
    os.replace(tmp.name, path)


def manage(root, load, validate, action, value=None):
    with (root / ".policy.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        compose_path, compose, peers, plan = load()
        current = read_accounts(plan)
        if action == "status":
            print("Account policy on disk", "disabled" if current is None else len(current))
            return
        if action == "accounts":
            if current is not None:
                print("Account policy already configured")
                return
            desired = sorted(a for role, a in identities(root).items() if role != "unauthorized")
        else:
            if current is None:
                raise ValueError("Run permissions --accounts first")
            if action == "list-accounts":
                print(*current, sep="\n")
                return
            account = address(value)
            if action == "check-account":
                print("Allowed" if account in current else "Denied")
                if account not in current:
                    raise SystemExit(1)
                return
            desired = current.copy()
            if action == "allow-account" and account not in current:
                desired.append(account)
            elif action == "remove-account" and account in current and len(current) > 1:
                desired.remove(account)
            else:
                raise ValueError("Duplicate, missing or last account")
        changes = {}
        for name, env, path, matches in plan:
            if not matches:
                raise ValueError("Configure node permissions first")
            env[FLAG] = "true"
            changes[path] = (f"{NODES} = {json.dumps(peers, indent=4)}\n"
                             f"{ACCOUNTS} = {json.dumps(sorted(desired), indent=4)}\n").encode()
        if current is None:
            changes[compose_path] = yaml.safe_dump(compose, sort_keys=False).encode()
        backup = root / "permission-backups" / str(time.time_ns())
        backup.mkdir(mode=0o700, parents=True)
        for path in changes:
            dest = backup / path.relative_to(root)
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(path, dest)
        print("Policy backup", backup)
        try:
            for path, data in changes.items():
                atomic(path, data)
            validate("config", "--quiet")
            if read_accounts(load()[3]) != sorted(desired):
                raise ValueError("Account verification failed")
        except (Exception, KeyboardInterrupt):
            for path in changes:
                atomic(path, (backup / path.relative_to(root)).read_bytes())
            raise
        print("Saved. Apply with rolling container recreation before relying on this policy.")
