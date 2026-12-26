# Local API

After creating devnet, run `python scripts/app_secrets.py` and `docker compose up -d --wait db` at the repository root. The helper generates only missing secrets. In backend run `npm ci`, `npm run build`, `npm test` and `npm start`. Migrations run under a PostgreSQL advisory lock. The service listens on 127.0.0.1:3001 by default.

POST /api/auth/nonce with a JSON address. Sign the exact returned message in the wallet, then POST /api/auth/verify with id and signature. A challenge is consumed on verification and expires after five minutes. The returned bearer token lasts one hour. Keep it in memory. Send it with GET /api/users/me and POST /api/auth/logout. GET /api/health checks database connectivity. The server never signs a user transaction.

```mermaid
sequenceDiagram
  Browser->>API: Request challenge for wallet
  API->>PostgreSQL: Save expiring nonce and message
  API-->>Browser: Message and challenge ID
  Browser->>Wallet: Request personal signature
  Browser->>API: Submit ID and signature
  API->>PostgreSQL: Consume unused challenge atomically
  API->>API: Recover and compare signer
  API->>PostgreSQL: Store digest of session token
  API-->>Browser: One-hour bearer token
```

## Ledger reads

Deploy the three contracts before starting the API or running its integration suite. The backend needs read-only metadata and deployment files, plus its own database password. It does not need wallet access. Swagger UI is at /api/docs and the OpenAPI document is at /api/openapi.json.

The indexer reads logs from the escrow deployment block in 500-block windows. It commits events and a hash checkpoint together and refuses to advance across a divergent checkpoint. A lock serializes concurrent sync attempts. The unique key uses contract, transaction hash and log index. /api/escrows and /api/escrows/{id} read current state directly. /api/escrows/{id}/history may lag by one polling interval. Public chain data is available to read-only auditors.

From contracts, run `npx tsx scripts/journey.ts release` or `npx tsx scripts/journey.ts refund` for a local integration transaction using 1 simulated TLT. These explicit lab commands run outside the backend. The first live runs paid the seller at block 5114 and refunded a second agreement at block 5122. A third mode, dispute, intentionally leaves the agreement open for evidence tests.

## Evidence

During a dispute, the buyer or seller signs submitEvidence with the SHA-256 digest of the original bytes. Then POST the same bytes to /api/escrows/{id}/evidence with a bearer token and Content-Type text/plain, image/png or application/pdf. Limit 5 MiB. The server matches the agreement, digest and signer in the contract event. Only the parties and assigned arbitrator can list metadata or download /api/escrows/{id}/evidence/{file}. Reads verify authenticated encryption, plaintext digest and on-chain commitment.

Encrypted files use AES-256-GCM with a fresh 12-byte nonce, a 16-byte tag and authenticated metadata. Protect the separate owner-only evidence_key and back it up outside the data directory. The lab has no managed key rotation. File header checks cannot rule out malicious content. Downloads use attachment disposition. The database retains access records and timestamps, never file contents. A failed commit can leave an unreferenced encrypted file. Avoid guessable evidence since public digests can be correlated.

```mermaid
sequenceDiagram
  Wallet->>Escrow: Commit SHA-256 digest
  Browser->>API: Upload bytes with session
  API->>Escrow: Verify participant and signer event
  API->>Storage: Write authenticated ciphertext
  API->>PostgreSQL: Record digest and actor
  Arbitrator->>API: Request download
  API->>Escrow: Check role and commitment
  API->>Storage: Read and authenticate
  API-->>Arbitrator: Return verified bytes
```

For a disposable lab agreement only, run `npx tsx scripts/journey.ts dispute` in contracts, followed by `npx tsx scripts/evidence.ts ID` with the printed ID. The second command submits two synthetic commitments, tests downloads and auditor denial, then signs a refund as the lab arbitrator. The first live test used agreement 3.
