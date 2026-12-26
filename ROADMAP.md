# TrustLock implementation checklist

Check items only after validation. Use simulated TLT throughout. Preserve chain history and keep generated state under ignored networks/.

## Infrastructure
- [x] 1–2.6 Inspect repository, manual Compose, dynamic provisioning and node CLI. Seven live validators observed. Fresh initialization and lifecycle regression tests remain pending.
- [x] 2.7A Compare static peers, public identities, disk policies, Docker subnet, runtime environment and RPC health.
- [x] 2.7A Demonstrate denial, temporary admission and denial after revocation with one persistent observer. Restore policy and verify chain progress.
- [x] 2.7B Create six separate encrypted wallets.
- [x] 2.7B Validate, list, allow, revoke and check accounts with atomic updates and rollback.
- [x] 2.7B Exercise signed transactions before and after revocation and rolling restarts.
- [x] 2.8 Allocate observer resources, update peers and permissions, sync and safely retire observers.
- [x] 2.8 Query membership at a specific block, map node identities and inspect pending votes.
- [x] 2.8 Guard quorum and validate 7 → 8 → 7 via explicit QBFT votes with historical hash checks.
- [x] 2.9 Modularize CLI, support named networks, detect address conflicts and validate configuration.
- [x] 2.9 Add health, ledger comparison, monitoring, structured logs, exports and restart recovery tests.

## Contracts and application
- [x] 3 Pin Hardhat, TypeScript, ethers and OpenZeppelin. Compile for London, deploy a zero-fee smoke contract and export ABI and addresses.
- [x] 4 Deploy fixed 1M TLT, distribute and inspect balances. Test transfers, allowances and supply invariants.
- [x] 5 Test agreement roles, deadlines, funding, delivery, cancellation, disputes, evidence commitments and arbitration timeouts.
- [x] 5 Verify settlement isolation, reentrancy defenses and locked balances with negative and randomized tests.
- [x] 6 PostgreSQL migrations, nonce login, signature replay protection and session logout.
- [x] 6 Build Express and PostgreSQL migrations, nonce sessions, authorization, validation, limits, health and OpenAPI.
- [x] 6 Index historical and live events idempotently and reconcile escrow histories with RPC.
- [x] 7 Encrypt off-chain evidence, verify SHA-256 commitments and test access logs, tampering and upload limits.
- [x] 8 Build responsive React wallet and role dashboards, agreement actions, evidence, TLT, history and settings. Test injected wallet changes and accessibility.
- [ ] 8 Manually verify MetaMask extension prompts.
- [x] 9 Add block and receipt explorer and live quorum and throughput charts.
- [x] 9 Optional [Prometheus and Grafana integration](docs/monitoring.md).

## Validation and distribution
- [x] 10 [Document threats](docs/security-validation.md) and run local authorization, replay, integrity, dependency, secret, RPC and container checks.
- [x] 11 [Measure](docs/experiments/measurements.md) latency, throughput, resources, recovery, sync and permission overhead for 4/7/optional 10 validators with 10/50/100/500 transactions. Publish measured data and charts.
- [x] 12 Integrate [persistent Compose services and CI](docs/compose.md) for tests, lint, builds, audits, secrets and configuration.
- [x] 13 Publish [setup](docs/getting-started.md), [architecture and screenshots](docs/architecture.md), contribution and security policies, [licensing scope](LICENSING.md) and changelog.
- [ ] 13 Decide whether to adopt a repository-wide license beyond the existing MIT contract headers.
- [x] 14 [Validate](docs/release-validation.md) clean clone, settlement and refund journeys, recovery and monitoring. Report results, limitations and release recommendation.
