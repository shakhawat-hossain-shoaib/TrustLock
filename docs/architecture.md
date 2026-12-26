# Architecture and trust boundaries

The packaged workspace runs on one Linux host. Express serves the React build and the API on loopback port 8080. The validators run in a separate Compose project. During development, Vite serves the browser on 5173 and proxies API calls to Express on 3001.

```mermaid
flowchart LR
  User[Browser] -->|HTTP| API[Express and indexer]
  User -->|Request signature| Wallet[Injected wallet]
  Wallet -->|Signed transaction| RPC[Besu RPC]
  API -->|Read state and logs| RPC
  RPC --> Chain[QBFT ledger]
  Chain --> Token[TrustLockToken]
  Chain --> Escrow[Escrow]
  Escrow -->|Transfer TLT| Token
  API --> DB[(PostgreSQL)]
  API --> Files[(Encrypted evidence)]
```

## Who decides what?

| Component | Responsibility | What to check |
| --- | --- | --- |
| Wallet | Signs challenges and transactions | Origin, chain ID, contract, amount and recipient |
| Besu | Applies local node and sender policies and reaches consensus | Membership, block progress and matching hashes |
| Escrow | Enforces participant roles, deadlines and payouts | Current state and successful receipt |
| API | Verifies login signatures, sessions and evidence access | Authorization and audit records |
| Indexer | Replays logs into PostgreSQL and checkpoints a block hash | Indexed height against the live head |

The API reads current agreement state from the contract. History comes from the database and may briefly lag. If the stored checkpoint hash disagrees with the chain, the indexer stops advancing. Verify the deployment, chain and database backup before recovery.

## What happens to evidence?

```mermaid
sequenceDiagram
  participant P as Buyer or seller
  participant C as Escrow contract
  participant A as API
  participant S as Evidence storage
  participant R as Arbitrator
  P->>C: Commit SHA-256 digest with wallet
  C-->>P: Confirm Evidence event
  P->>A: Upload original bytes with session
  A->>C: Check state, signer and digest
  A->>S: Store encrypted bytes and metadata
  R->>A: Request file with session
  A->>C: Check role and commitment
  A->>S: Read encrypted file
  A->>A: Authenticate, decrypt and verify digest
  A-->>R: Return verified file
```

The contract exposes the digest and signer. PostgreSQL holds metadata and access records. The evidence directory contains ciphertext. The API can decrypt files, so anyone with administrative control of the host is inside the trust boundary. Keep evidence synthetic. A matching digest establishes file integrity and says nothing about the truth of a claim.

## Reading the live workspace

These captures show the local seven-validator lab on 26 December 2026. The first-run guide creates four validators.

![Network view with five commit seals and a quorum of five](screenshots/network.png)

The dashed line shows the current quorum. An idle network can produce blocks with zero transactions. Compare the latest block age and peer counts before diagnosing an outage.

![Block 5412 with parent hash, gas used and one linked transaction](screenshots/explorer.png)

In Explorer, select the transaction link to inspect the receipt. In this lab, block 5412 contains the arbitrator's refund for agreement 5. Use a block number from your own history when following the same steps.

See [contract transitions](smart-contracts.md), [API login flow](api.md) and [runtime checks](security-validation.md).
