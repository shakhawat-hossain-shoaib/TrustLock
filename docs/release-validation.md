# Release validation · 26 December 2026

**Recommendation — ready for a supervised local demo with simulated TLT.** Hold public distribution until the repository license is settled, the candidate is committed and hosted CI passes. Verify real MetaMask prompts before a wallet-led demo. The lab has no production approval.

## Candidate and environment

A temporary Git repository captured the working tree based on `3242b24`, including uncommitted application and infrastructure changes. The unrelated untracked baseline capture and ignored state were excluded. A fresh local Git clone started without network state, credentials, installed dependencies or deployment records. This exercises the local candidate. Cloning the remote branch alone will omit unpublished work.

The isolated qa14 network used four Besu validators, chain 202613, a two-second block period and fresh wallet identities. It ran beside the existing seven-validator development network. The test used loopback RPC ports 9945–9948, PostgreSQL port 55514 and the workspace on 18014. Contract scripts read the allocated RPC port from network metadata. The browser tests used injected test providers. Keep browser wallets disconnected from parallel labs that share a chain ID.

## Verified outcomes

| Check | Observation |
| --- | --- |
| Installation | Fresh Python environment, npm ci in all three packages, contract type check, Solidity compilation and both application builds passed. |
| Test suites | 18 Python, 9 contract, 3 API and 7 Chrome tests passed. The 37-test count excludes reruns. |
| Dependency and runtime checks | Ruff and pip check passed. Three npm audits reported zero advisories. Local secret, permission, Docker and app checks passed. |
| Payment | Agreement 1 paid the seller 1 TLT at block 20. |
| Refund | Agreement 2 entered dispute at block 27. The arbitrator refunded the buyer 1 TLT at block 28. |
| Reconciliation | Buyer 9,999 TLT, seller 10,001 TLT, deployer 980,000 TLT and zero locked. Both journeys asserted buyer and seller balances and the locked total. |
| Validator outage | The monitor reported four active validators at block 36. While node 4 was stopped, block 40 showed three active validators, quorum three and degraded health. |
| Recovery | Four validators agreed at block 42. Each returned the original block 36 hash after recovery. |
| Persistence | Restarting PostgreSQL and the application preserved both indexed state sequences, payment recipients, amounts, transaction hashes and successful receipts. |
| Full stack restart | All four validators were healthy at block 66 and reached 86. Both settlement records matched and all seven Chrome tests passed again. The isolated services were then stopped. |

The monitor emitted two synchronization samples without shared block or active counts. The initial validation reader assumed those fields were always present. Rechecking the same stream with optional fields confirmed the healthy → degraded → healthy sequence. See [monitoring guidance](network-setup.md).

## Settlement records

| Record | Hash |
| --- | --- |
| Release | `0xd3aefd35b30029cdc0dd9d2b6dacfb54240750947599e65f5aeca881d59b1fb5` |
| Refund | `0xb3fa62122f2f5bc8565a08b06478473e9bca7220497e0b8f9dab937bcf6a6b5a` |
| Checkpoint 36 | `0x39f1e9bdead5b5f0934c6b89529932a4f05b325a474ff9fd438f39bbb438d007` |

These identifiers belong to the disposable test chain. New deployments produce different identifiers.

## Repeat the checks

1. Follow the [first-run guide](getting-started.md) through the first payment on a fresh dedicated lab. Use the default ports if available.
2. Run `(cd contracts && npx --no-install tsx scripts/journey.ts refund)`. Wait for indexing, then run `python scripts/verify_journeys.py`. The verifier expects exactly those two agreements in that order.
3. Start `python trustlock.py monitor` in another terminal. Record a healthy checkpoint. On this disposable four-validator lab only, stop node 4 with `python trustlock.py stop-node 4`. Confirm the remaining validators advance, then run `python trustlock.py start-node 4`. Wait for `python trustlock.py verify-ledger` to pass.
4. Stop the app and database with `docker compose stop`. Restart the validators with `python trustlock.py restart`, wait for healthy consensus and run `docker compose up -d --wait`. Compare both lines from the verifier with the initial output. Run the [browser checks](compose.md).

The [CI workflow](../.github/workflows/ci.yml) includes both settlement paths and compares the verifier output across an application and database restart. The verifier was added during validation and run against the isolated clone. The hosted workflow itself remains untested. Single-host recovery does not establish independent failure domains, backup restoration, production capacity or security assurance. See the [security scope](security-validation.md) and [benchmark limitations](experiments/benchmark.md).
