# Can an unlisted observer peer with node 1?

Run `python -m scripts.node_permissioning` from the repository root with the virtual environment active. Use the original seven-validator devnet before account permissioning. Reserve 172.29.0.18 and loopback port 9552. Avoid concurrent configuration changes. Docker rejects occupied addresses or ports.

The experiment uses Besu 26.10.2, chain 202613 and the existing read-only genesis mount on trustlock-devnet_besu-network (172.29.0.0/24). The observer has discovery disabled, a fresh data directory and only node 1 as a static peer. Its identity stays fixed across trials. No QBFT votes are submitted.

The script changes only node 1's policy and restarts that validator twice. Six other validators remain available, above the five required for quorum. It restores the original bytes in a finally block. After a host failure, compare the run's original.toml with node 1's permissions_config.toml, restore the saved file if needed, restart node 1 and check status. The stopped probe and its private data remain local. Each rerun consumes additional disk.

The printed directory under networks/devnet/experiments contains private probe logs and JSON samples every two seconds in observer, node 1, node 2 order. Node 2 measures independent progress. Require ten consecutive matching samples per stage. A disconnected observer can report eth_syncing false while behind. Check height and peer counts together.

[Besu local permissioning](https://docs.besu-eth.org/private-networks/concepts/permissioning) controls connections at the enforcing node. Another peer may have a different policy. QBFT membership determines who signs blocks. JSON-RPC access depends on listening interfaces, published ports and API configuration. The observer's RPC remains reachable from the host during denial.

## Observed on 26 December 2026 (Dhaka)

Run 1798222877728211277 passed. The initial run used the container name trustlock-permission-probe. Subsequent runs append the run ID.

| Stage | Observer peers at end | Observer height | Node 1 peers at end | Node 2 height |
|---|---:|---:|---:|---:|
| Excluded | 0 | 0 → 0 | 6 | 3093 → 3103 |
| Allowed on node 1 | 1 | 0 → 3133 | 7 | 3105 → 3133 |
| Revoked and observer restarted | 0 | 3133 → 3133 | 6 | 3135 → 3144 |

The probe logged a disconnect in the first stage and found a common ancestor during admission. During download eth_syncing reported current block 1000 and target 3126. All final samples returned false. Genesis hashes matched and the seven QBFT addresses were unchanged. The policy matched the original byte for byte. This tests reconnection to node 1 after restart. It does not establish immediate live eviction or independently test every validator's inbound behavior.
