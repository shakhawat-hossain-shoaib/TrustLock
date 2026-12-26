# Changelog

## Unreleased

### Escrow and evidence

- Added deployer-funded simulated TLT transfers, balance queries and duplicate payment checks to the [CLI](docs/smart-contracts.md#distribute-existing-simulated-tlt).

- Added fixed-supply simulated TLT, escrow funding, delivery, settlement, arbitration and deadline-based expiry.
- Added single-use wallet login, session logout, indexed agreement histories and encrypted evidence with on-chain commitments.
- Added role dashboards, a block and receipt explorer, and live quorum and throughput charts.

### Infrastructure and operations

- Added optional [Prometheus and Grafana monitoring](docs/monitoring.md) with local alerts.

- Added named Besu networks, node and account permissioning, QBFT membership changes and ledger health reporting.
- Packaged the workspace and PostgreSQL with Docker Compose. Added CI for a disposable four-validator lab.
- Added [security checks](docs/security-validation.md) and [four- and seven-validator measurements](docs/experiments/measurements.md).

### Verification still open

- Manual MetaMask prompt verification and hosted CI execution remain open. Track progress in the [roadmap](ROADMAP.md).
