# Inspect QBFT membership

Run `python trustlock.py list-validators` for the first responding node's view at a specific block. Run `python trustlock.py list-nodes` to include configured observers. Node IDs are matched using the Ethereum address derived from each public key. Presence in the configuration does not establish availability.

Use `python trustlock.py pending-votes` to inspect each node's local proposals. An unavailable endpoint is reported separately. An empty object means no pending proposal on that endpoint.

For this [QBFT configuration](https://docs.besu-eth.org/private-networks/how-to/configure/consensus/qbft), seven validators need five signatures and eight need six. Both tolerate two Byzantine faults. At block 3326 the devnet reported seven validators. All seven local proposal maps were empty during inspection.
