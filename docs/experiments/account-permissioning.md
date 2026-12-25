# Account permissioning lab

Install requirements.txt and run `python trustlock.py create-wallets` once per initialized lab. The command refuses existing material. It generates separate deployer, buyer, seller, arbitrator, auditor and unauthorized identities using eth-account and verifies each encrypted keystore by decryption.

The ignored networks/devnet/wallets directory holds the keystores. The random password is in networks/devnet/wallet-password with mode 0600. Neither path is mounted into the running validators. A local user who can read both can sign as any lab identity. Never share the network directory, reuse these keys outside the lab or fund them with real assets.
