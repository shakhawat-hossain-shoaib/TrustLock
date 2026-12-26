# Local security validation

TrustLock uses simulated TLT on a private devnet. The lab trusts the Docker host, API process and local administrators. Agreement metadata, participant addresses, transaction history and commitments are visible to auditors. Keep personal information out of public fields.

| Threat | Control and remaining exposure |
| --- | --- |
| Replayed wallet login | PostgreSQL consumes a challenge once. Tests submit simultaneous and subsequent copies, a wrong signer and an expired challenge. A stolen live bearer token remains usable until logout or expiry. |
| Unrelated wallet reads or uploads evidence | API checks the session and on-chain roles before accessing files. The test signs in with a temporary wallet and checks list, upload and download denial on agreement 1. An empty deployment exercises missing agreement handling instead. |
| Evidence replacement | Tests alter ciphertext and change record context. Downloads also compare the content digest with the commitment. Encryption cannot protect plaintext from a compromised API host with the evidence key. |
| Unintended administrative access | Check Docker port bindings, RPC module and host settings, permission flags and container isolation. Local software and peers on the Docker network can still reach sensitive services. Restrict host access and keep the QBFT endpoint private. |
| Credential disclosure | Check file modes and scan tracked and non-ignored working files for sensitive filenames and selected key patterns. The scan excludes history and ignored files. Revoke exposed credentials before cleaning up copies. |
| Dependency drift | Review registry advisories and test lockfile changes. Python dependency consistency checks do not assess advisories. |

## Reproduce

Start the devnet and database as described in [API setup](api.md). Use the project virtual environment with requirements installed. Run from the repository root.

```sh
.venv/bin/python scripts/security_checks.py
.venv/bin/python -m pip check
(cd backend && npm run build && npm test)
(cd contracts && npm test)
for project in backend frontend contracts; do
  (cd "$project" && npm audit) || exit 1
done
```

The Docker check reads live container metadata and expects the default Compose service names. It examines environment settings and published ports, without testing every effective RPC method or scanning image packages. Backend tests create temporary login records, append access denials and may advance the event index. Contract tests use Hardhat locally.

## 26 December 2026

Seven Besu containers and one PostgreSQL container passed. The working tree scan and three private file mode checks reported no findings. Three backend tests and nine contract tests passed. All three npm audits reported zero known vulnerabilities. Python reported no broken requirements. These results apply to the tested local configuration.
