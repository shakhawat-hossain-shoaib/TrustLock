# Persistent TrustLock workspace

Use Linux Docker Engine with Compose. Start the [devnet](getting-started.md) and check that the simulated token and escrow [deployments](smart-contracts.md) exist under networks/devnet/deployments. Keep validators in their generated Compose project so the network CLI can continue managing them independently.

From the repository root, as the user who owns the lab files, run the following commands.

```sh
export LAB_UID="$(id -u)" LAB_GID="$(id -g)"
.venv/bin/python scripts/app_secrets.py
docker compose config --quiet
docker compose up --build -d --wait --wait-timeout 180
.venv/bin/python scripts/security_checks.py --app
```

Open [TrustLock](http://127.0.0.1:8080). Use the exact origin shown when signing in. The packaged Express process serves React, the API and the indexer. It uses Linux host networking to reach the existing loopback RPC and PostgreSQL ports. This gives the process access to other host network services. It listens only on 127.0.0.1. Leave port 8080 available. The development servers on 3001 and 5173 are optional.

The app runs with a read-only root filesystem and no Linux capabilities. Compose mounts deployment records, network metadata and two secrets read-only. The evidence directory is writable. The default UID and GID are 1000. Export the values above in each shell when using another account. No validator keys, wallet files or Docker socket are mounted into the app.

## Operations

- Inspect health with `docker compose ps` and recent startup errors with `docker compose logs --tail=50 app`. If startup fails, verify the chain, deployment records, file ownership and database health.
- Run `docker compose stop` to stop the app and database. Run `docker compose up -d --wait` to resume. Both services restart after Docker restarts unless explicitly stopped.
- PostgreSQL uses the existing pgdata volume. Preserve that volume, encrypted evidence and the original secrets together with the devnet backup. Removing the volume or replacing the encryption key can make records unavailable.
- Run `cd frontend && PLAYWRIGHT_BASE_URL=http://127.0.0.1:8080 npm test` with dependencies installed and Chrome available.

## CI

The [GitHub Actions workflow](../.github/workflows/ci.yml) runs on pushes and pull requests. A disposable Linux runner creates four validators and fresh wallets, deploys the contracts, completes a simulated release and an arbitrated refund and verifies settlement records after restarting the application and database. It runs Python lint and tests, package consistency and npm audits, TypeScript builds, contract and API tests, configuration and secret checks, and Chrome tests. No existing lab credentials are needed. Python package consistency does not cover vulnerability advisories.
