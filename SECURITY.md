# Security policy

TrustLock is a local development lab for simulated TLT. The current development branch is the review target. No production release or supported maintenance branch has been announced.

## Report a vulnerability privately

Open the [repository security page](https://github.com/shakhawat-hossain-shoaib/TrustLock/security). If **Report a vulnerability** is available, use it to submit a private report. Otherwise, request a private contact channel from the maintainer through their [GitHub profile](https://github.com/shakhawat-hossain-shoaib). If no private route is available, limit any public request to asking for a reporting contact. Withhold vulnerability details until a private channel is established.

Include the affected commit, component, observed impact, minimal reproduction in a disposable lab and any redacted diagnostics. Omit credentials, wallet material, bearer tokens, evidence contents and live network directories. Coordinate disclosure with the maintainer.

## Operate the lab

- Keep the RPC endpoints, database and app on the local host. The packaged process uses host networking.
- Use separate development wallets. Never fund lab accounts with real assets.
- Treat on-chain addresses, terms hashes, evidence commitments and transaction metadata as visible to ledger readers.
- If a credential is exposed, stop affected services and restrict access. Preserve a protected backup before changing keys. Replacing the evidence key without a migration makes existing evidence unreadable.
- See [validation scope and limitations](docs/security-validation.md) and [recovery guidance](docs/network-setup.md).
