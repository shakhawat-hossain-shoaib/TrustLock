# Account permissioning lab

Install requirements.txt and run `python trustlock.py create-wallets` once per initialized lab. The command refuses existing material. It generates separate deployer, buyer, seller, arbitrator, auditor and unauthorized identities using eth-account and verifies each encrypted keystore by decryption.

The ignored networks/devnet/wallets directory holds the keystores. The random password is in networks/devnet/wallet-password with mode 0600. Neither path is mounted into the running validators. A local user who can read both can sign as any lab identity. Never share the network directory, reuse these keys outside the lab or fund them with real assets.

Run `python trustlock.py permissions --accounts` to initialize the five trusted addresses. Repeating it preserves subsequent revocations. Use `list-accounts`, `check-account ADDRESS`, `allow-account ADDRESS` and `remove-account ADDRESS`. A denied check exits 1. The CLI rejects invalid mixed-case checksums, duplicates, the last removal and inconsistent policies. It preserves the node entries and backs up changed files before replacing them individually. Failed validation restores the backups. After a host crash inspect the printed backup directory before restarting.

These commands describe disk state. Recreate one service at a time to apply it, waiting for peer recovery and block progress. During rollout policies differ, so pause application submissions. Local filtering cannot guarantee that other nodes reject a transaction or substitute for contract authorization.
