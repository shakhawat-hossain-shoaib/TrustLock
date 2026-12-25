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
