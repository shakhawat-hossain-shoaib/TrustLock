# Account permissioning lab

Install requirements.txt and run `python trustlock.py create-wallets` once per initialized lab. The command refuses existing material. It generates separate deployer, buyer, seller, arbitrator, auditor and unauthorized identities using eth-account and verifies each encrypted keystore by decryption.

The ignored networks/devnet/wallets directory holds the keystores. The random password is in networks/devnet/wallet-password with mode 0600. Neither path is mounted into the running validators. A local user who can read both can sign as any lab identity. Never share the network directory, reuse these keys outside the lab or fund them with real assets.

Run `python trustlock.py permissions --accounts` to initialize the five trusted addresses. Repeating it preserves subsequent revocations. Use `list-accounts`, `check-account ADDRESS`, `allow-account ADDRESS` and `remove-account ADDRESS`. A denied check exits 1. The CLI rejects invalid mixed-case checksums, duplicates, the last removal and inconsistent policies. It preserves the node entries and backs up changed files before replacing them individually. Failed validation restores the backups. After a host crash inspect the printed backup directory before restarting.

These commands describe disk state. Recreate one service at a time to apply it, waiting for peer recovery and block progress. During rollout policies differ, so pause application submissions. Local filtering cannot guarantee that other nodes reject a transaction or substitute for contract authorization.

## Seven-validator integration test

1. Run `python -m scripts.apply_accounts`. This recreates one container at a time with its persistent mount. It checks runtime flags, historical hashes, membership, peer recovery and height. If interrupted, recover the affected service and rerun after the mesh is healthy.
2. Run `python -m scripts.account_permissioning`. A signed zero-value buyer self-transfer must succeed. The unlisted identity must receive Besu error -32007 on every endpoint.
3. Run `python -m scripts.account_revocation` during an exclusive lab window. This removes the buyer, applies the policy, checks all seven endpoints, restores the buyer and rolls again. After a host failure check the buyer with check-account, re-add if absent and repeat step 1.

On 26 December 2026 (Dhaka), Besu 26.10.2 accepted buyer transactions in blocks 3246 and 3255. After removal, ports 9545–9551 each returned -32007 for the buyer. Restoration succeeded in block 3288. A repeat run succeeded in 3292. The unlisted wallet received -32007 from all seven endpoints before and after the cycle. These zero-gas-price self-transfers test RPC submission only. No TLT contract was involved.
