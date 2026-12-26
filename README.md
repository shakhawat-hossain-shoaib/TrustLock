# TrustLock

TrustLock is a local escrow lab for **simulated TLT**. A buyer deposits tokens, a seller marks delivery, and an independent arbitrator can resolve a dispute. Anyone with access to the lab can inspect the ledger without connecting a wallet.

![Auditor dashboard with five agreements on the seven-validator devnet](docs/screenshots/dashboard.png)

## Run the lab

- **Starting from a clone?** Follow the [first-run guide](docs/getting-started.md) to provision four Besu validators, create lab wallets, deploy contracts and start the app.
- **Already have a deployed devnet?** Follow the [Compose guide](docs/compose.md) to resume the app and PostgreSQL. Open [the workspace](http://127.0.0.1:8080) on the Docker host.
- **Trying a transaction?** Follow the [buyer, seller and arbitrator walkthrough](docs/frontend.md). Use dedicated lab accounts and synthetic evidence.

## How escrow works

The buyer and seller agree on terms privately. The buyer records the document digest, token amount, participants and deadlines on the ledger. The seller accepts before the buyer approves and deposits TLT. After delivery, the buyer can release payment. Either party can dispute within the applicable deadline.

[Contract rules](docs/smart-contracts.md) specify who can settle each state. Expiry requires a transaction. A deadline by itself moves no tokens.

## Explore the project

| Goal | Guide |
| --- | --- |
| Trace a signature, payment or evidence file | [Architecture and trust boundaries](docs/architecture.md) |
| Run a second network or check recovery | [Network operations](docs/network-setup.md) |
| Inspect or distribute simulated TLT | [Token CLI](docs/smart-contracts.md#distribute-existing-simulated-tlt) |
| Manage membership and access | [Validators](docs/validator-management.md) · [Node permissions](docs/permissioning.md) · [Accounts](docs/experiments/account-permissioning.md) |
| Develop locally | [API and indexer](docs/api.md) · [Frontend](docs/frontend.md) · [Contributing](CONTRIBUTING.md) |
| Monitor the running lab | [Prometheus and Grafana](docs/monitoring.md) |
| Evaluate the lab | [Benchmarks](docs/experiments/measurements.md) · [Security validation](docs/security-validation.md) · [Roadmap](ROADMAP.md) |

## Project status

[Release validation report](docs/release-validation.md) · 37 automated tests passed in the local release lab.

TrustLock is a development lab. Validators on one host share a failure domain. Keep real funds, personal data and production keys outside the lab. See the [security policy](SECURITY.md), [changelog](CHANGELOG.md) and [licensing notes](LICENSING.md).
