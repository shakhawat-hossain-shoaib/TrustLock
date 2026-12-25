# Inspect QBFT membership

Run `python trustlock.py list-validators` for the first responding node's view at a specific block. Run `python trustlock.py list-nodes` to include configured observers. Node IDs are matched using the Ethereum address derived from each public key. Presence in the configuration does not establish availability.

Use `python trustlock.py pending-votes` to inspect each node's local proposals. An unavailable endpoint is reported separately. An empty object means no pending proposal on that endpoint.

For this [QBFT configuration](https://docs.besu-eth.org/private-networks/how-to/configure/consensus/qbft), seven validators need five signatures and eight need six. Both tolerate two Byzantine faults. At block 3326 the devnet reported seven validators. All seven local proposal maps were empty during inspection.

## Expand and contract the full-mesh lab

Use an exclusive maintenance window. Start with healthy nodes, identical policies, synchronized ledgers, no pending votes and at least four validators. Run these commands in order on the original seven-node lab.

```bash
python trustlock.py add-node
python trustlock.py list-nodes
python trustlock.py add-validator 8 --lab
python trustlock.py list-validators
python trustlock.py remove-validator 8 --lab
python trustlock.py pending-votes
python trustlock.py remove-node 8
```

The CLI checks the next sequential IP and loopback port before generating an isolated identity. It updates static peer lists and node policies while preserving account entries. Existing containers restart one at a time. The observer must catch up and agree on the saved block before promotion.

Use `--voter 1` in place of `--lab` to submit a proposal only from node 1. A successful proposal is not proof that the vote passed. Query membership again. The explicit lab option coordinates votes from all eligible local validators except the target. These nodes share a single operator. Independent organizations must each approve and operate their own voting endpoints.

Only the newest dynamically added node can be retired, after it leaves consensus. The CLI stops its container and retains its entire directory under the printed topology backup. Do not manually restart a retired container. Earlier validator data stays in place.

A configuration validation failure restores previous files. If a container fails during rollout, pause topology changes, check Compose status and logs and recover the failed service first. Compare the private topology backup with current files before resuming. Never restore an old validator set by replacing genesis. Pending proposals and confirmed membership must be checked on chain.

## Live transition on 26 December 2026

The original history checkpoint was block 4693. The observer caught up through block 4712. The eight-validator set appeared at block 4720 with quorum six. After a second vote all eight endpoints reported seven validators by block 4729, with quorum five. No proposals remained pending. Each step compared historical block hashes across the participating nodes.
