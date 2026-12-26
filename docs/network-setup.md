# Isolated development networks

Install requirements.txt under Python 3.11+ with Docker Compose available. From the repository root run:

```bash
python trustlock.py init --name researchnet --nodes 4 --chain-id 202614 --block-time 3
python trustlock.py start --name researchnet
python trustlock.py health --name researchnet
python trustlock.py verify-ledger --name researchnet
python trustlock.py monitor --name researchnet
python trustlock.py stop --name researchnet
```

Every CLI command accepts --name after the command. Without it the original devnet remains selected. Use distinct chain IDs. Initialization checks Docker subnets, saved projects and local RPC availability. Host routing and VPN ranges require separate review. Existing directories are refused. The Python modules under cli handle layout, observation, policy and membership. The original entry point still orchestrates genesis and Compose.

Health, verify-ledger and export emit a JSON snapshot suitable for redirection. Monitor streams JSON Lines until interrupted. The snapshot compares the block hash at the lowest reported height, allows two blocks of skew and checks QBFT membership, connected peers, sync and block freshness. Exit status 1 indicates degraded health. The active count estimates reachable validators, not signature participation. Genesis alone fails freshness until block production starts.

## Backup and recovery

Stop the named network before making a consistent offline copy of its entire directory to encrypted storage. Protect wallets, passwords and validator keys separately. Record the last verified block hash and save the Compose and Besu versions. Do not copy running databases. Never launch a duplicate identity while its original is active. Restore the complete snapshot into an empty directory with its original name and ownership on an isolated host. Check Docker subnet and RPC availability, then start and compare the saved height and hash on every validator. Keep the original until recovery is verified.

A four-validator labcheck network on chain 202614 ran concurrently with devnet using 10.203.1.0/24 and ports 9645–9648. All four nodes retained the block 4 hash after restarting and reached block 5. The lab was then stopped. Offline backup restoration has not been exercised.

When processing monitor output, check `healthy` and `error` before reading aggregate fields. A recovering node can report a height several blocks behind its peers. While the CLI waits for synchronization it can emit a degraded sample with individual node heights and no shared `block`, `hash`, `active` or `quorum`. Treat missing values as unavailable.
