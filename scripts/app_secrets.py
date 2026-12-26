"""Initialize missing lab secrets without replacing established credentials."""
import os
import secrets
from pathlib import Path

root = Path(os.environ.get("LAB_ROOT", Path(__file__).resolve().parents[1] / "networks/devnet"))
if not (root / "config/network.json").is_file():
    raise SystemExit("Initialize devnet first")
directory = root / "private"
directory.mkdir(mode=0o700, exist_ok=True)
for name in ("db_password", "evidence_key"):
    try:
        descriptor = os.open(directory / name, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    except FileExistsError:
        continue
    with os.fdopen(descriptor, "w") as secret:
        secret.write(secrets.token_hex(32))
(root / "evidence").mkdir(mode=0o700, exist_ok=True)
