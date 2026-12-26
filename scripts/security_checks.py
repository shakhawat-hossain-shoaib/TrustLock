"""Read-only checks for the local TrustLock devnet. Never print secret values."""

import argparse
import json
import os
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEVNET = Path(os.environ.get("LAB_ROOT", ROOT / "networks/devnet"))
PROJECT = os.environ.get("COMPOSE_PROJECT_NAME", "trustlock-app")
failures = []


def check(condition, label):
    if not condition:
        failures.append(label)
        print("FAIL", label)


def output(*args):
    return subprocess.check_output(args, cwd=ROOT)


def secrets():
    files = (
        output("git", "ls-files", "-z", "--cached", "--others", "--exclude-standard")
        .decode()
        .split("\0")
    )
    pattern = re.compile(
        rb"-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----|"
        rb"(?:AKIA|ASIA)[A-Z0-9]{16}|ghp_[A-Za-z0-9]{36}|"
        rb"(?i:private_key|privatekey|evidence_key)\W{1,8}(?:0x)?[a-fA-F0-9]{64}"
    )
    for name in filter(None, files):
        path = ROOT / name
        if path.is_symlink() or not path.is_file():
            continue
        check(
            path.name
            not in {".env", "wallet-password", "db_password", "evidence_key", "key"}
            and path.suffix not in {".key", ".pem"}
            and not pattern.search(path.read_bytes()),
            f"review {name!r}",
        )
    for name in ("wallet-password", "private/db_password", "private/evidence_key"):
        path = DEVNET / name
        check(
            not path.is_symlink()
            and path.is_file()
            and not path.stat().st_mode & 0o077,
            f"private permissions on {name}",
        )


def containers():
    config = json.loads((DEVNET / "config/network.json").read_text())
    import yaml

    services = yaml.safe_load((DEVNET / "docker-compose.yml").read_text())["services"]
    expected = {s["container_name"] for s in services.values()}
    check(bool(expected), "configured nodes")
    expected.add(f"{PROJECT}-db-1")
    for c in json.loads(output("docker", "inspect", *sorted(expected))):
        name = c["Name"].lstrip("/")
        host = c["HostConfig"]
        check(c["State"]["Running"], name + " running")
        check(
            not host["Privileged"]
            and host["NetworkMode"] != "host"
            and all(m["Destination"] != "/var/run/docker.sock" for m in c["Mounts"]),
            name + " container isolation",
        )
        ports = {k: v for k, v in c["NetworkSettings"]["Ports"].items() if v}
        db = name == f"{PROJECT}-db-1"
        check(
            set(ports) == {"5432/tcp" if db else "8545/tcp"}
            and all(
                p["HostIp"] in {"127.0.0.1", "::1"}
                for bindings in ports.values()
                for p in bindings
            ),
            name + " loopback ports",
        )
        if db:
            continue
        env = dict(item.split("=", 1) for item in c["Config"]["Env"])
        check(
            set(env.get("BESU_RPC_HTTP_API", "").split(","))
            == {"ETH", "NET", "WEB3", "QBFT"},
            name + " RPC modules",
        )
        check(
            set(env.get("BESU_HOST_ALLOWLIST", "").split(","))
            == {"localhost", "127.0.0.1"},
            name + " host allowlist",
        )
        for kind in ("NODES", "ACCOUNTS"):
            check(
                env.get(f"BESU_PERMISSIONS_{kind}_CONFIG_FILE_ENABLED") == "true",
                name + " " + kind.lower() + " permissioning",
            )
        check(
            env.get("BESU_NETWORK_ID") == str(config["chainId"]), name + " network ID"
        )
    print(f"Checked {len(expected)} containers")


def application():
    app = json.loads(output("docker", "inspect", f"{PROJECT}-app-1"))[0]
    host = app["HostConfig"]
    check(
        app["State"].get("Health", {}).get("Status") == "healthy", "application health"
    )
    check(
        host["ReadonlyRootfs"]
        and not host["Privileged"]
        and "ALL" in host["CapDrop"]
        and "no-new-privileges:true" in host["SecurityOpt"]
        and app["Config"]["User"].split(":")[0] not in {"", "0", "root"},
        "application privileges",
    )
    mounts = {m["Destination"]: m["RW"] for m in app["Mounts"]}
    check(
        mounts
        == {
            "/lab/config/network.json": False,
            "/lab/deployments": False,
            "/run/secrets/db_password": False,
            "/run/secrets/evidence_key": False,
            "/lab/evidence": True,
        },
        "application mounts",
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--app", action="store_true", help="also check the packaged workspace"
    )
    args = parser.parse_args()
    secrets()
    containers()
    if args.app:
        application()
    print(f"{len(failures)} failed checks")
    sys.exit(bool(failures))
