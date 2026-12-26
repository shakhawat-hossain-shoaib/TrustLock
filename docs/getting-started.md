# First run on Linux

Use a fresh checkout with Docker Engine, Docker Compose, Python 3.11+ with venv, and Node 22.22.1 with npm. Run commands from the repository root as the non-root user who owns the checkout and can run Docker. The default lab uses chain 202613, RPC ports 9545–9548, PostgreSQL on 55432 and the workspace on 8080.

If `networks/devnet` already exists, inspect it before continuing. For an existing deployment, use [restart instructions](#restart-an-existing-lab).

## 1. Prepare the tools

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
docker compose version
(cd contracts && npm ci && npm run compile)
```

## 2. Create a permissioned network

```sh
python trustlock.py init --nodes 4
python trustlock.py create-wallets
python trustlock.py permissions --accounts
python scripts/app_secrets.py
python trustlock.py start
python trustlock.py health
```

Wait for all four validators to connect and produce blocks. Repeat the health command until it reports `"healthy": true`. The deployment tools read the allocated RPC port from network metadata. Browser wallet setup assumes port 9545. Check the RPC address before signing.

The five allowed identities are deployer, buyer, seller, arbitrator and auditor. The sixth wallet is reserved for denial tests. Keep the entire generated network directory private. Anyone holding both keystores and the wallet password can act as the corresponding users.

## 3. Deploy and distribute once

```sh
(
  set -e
  cd contracts
  npm run deploy -- TrustLockToken
  npm run distribute
  npm run deploy -- Escrow
  npm run balances
)
```

Before any trades, the buyer and seller should each hold 10,000 simulated TLT. Deployment records live in `networks/devnet/deployments`. After an interruption, check those records and balances before continuing. Preserve the existing chain and records.

## 4. Start the workspace

```sh
export LAB_UID="$(id -u)" LAB_GID="$(id -g)"
docker compose up --build -d --wait --wait-timeout 180
python scripts/security_checks.py --app
```

Open [Overview](http://127.0.0.1:8080/#dashboard). A fresh deployment has zero agreements. In [Network](http://127.0.0.1:8080/#network), verify that the head advances. Four validators need three commit seals. The [architecture screenshots](architecture.md) show an older lab with seven validators.

## 5. Try a payment

To exercise a complete payment without importing a browser wallet, run the following command once. It creates a new agreement and pays the seller **1 simulated TLT** using the generated lab identities.

```sh
(cd contracts && npx --no-install tsx scripts/journey.ts release)
```

Open [Agreements](http://127.0.0.1:8080/#agreements) and inspect the completed agreement and its transaction history. Indexing can take a few seconds. For interactive signing, see the [wallet walkthrough](frontend.md).

## Restart an existing lab

```sh
. .venv/bin/activate
export LAB_UID="$(id -u)" LAB_GID="$(id -g)"
python trustlock.py start
python trustlock.py health
```

Once healthy, run `docker compose up -d --wait`. To stop cleanly, run `docker compose stop` followed by `python trustlock.py stop`. Preserve the database volume, evidence, keys and chain together. See [Compose operations](compose.md) and [network recovery](network-setup.md).
