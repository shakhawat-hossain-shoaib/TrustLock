# Escrow workspace

For the packaged app, open http://127.0.0.1:8080 and skip the development server. Verify that the sign-in prompt matches the origin you opened.

Use Node 22.22 and the [running API](api.md) with deployed contracts. From frontend run `npm ci` and `npm run dev`. Open http://127.0.0.1:5173 on the devnet host during development. Vite forwards /api to loopback port 3001. All transactions use the injected wallet. The browser never needs access to the networks directory.

## Using the lab

- Browse as an auditor without signing in. Network totals cover the whole contract. Role and dispute filters operate on the displayed page of 25 recent agreements. Use Next to check older pages.
- Connect a dedicated development wallet. Confirm the chain ID 202613 and the site origin in MetaMask. If prompted, approve adding the lab network with RPC http://127.0.0.1:9545. Its native currency is separate from simulated TLT. An account must be permitted to submit transactions.
- Signing the login challenge starts a one-hour session. Disconnect ends that session in the app. Revoke site access in MetaMask separately if needed. Changing accounts or networks requires a new login.
- Create an agreement using a local document and two future deadlines in local time. Only the SHA-256 hash is submitted. Share the original privately and compare the digest before accepting.
- The seller accepts. The buyer approves the exact TLT amount and deposits it in a separate transaction. The seller marks delivery. The buyer can then release payment. Wait for each receipt before the next action.
- For a dispute, open the agreement and select Raise dispute. Buyer or seller can commit and upload evidence while arbitration remains open. A published hash cannot be removed. If upload fails after confirmation, retry the same file with the same wallet. The arbitrator can verify downloads and choose the recipient. See [settlement rules](smart-contracts.md).
- Dashboard reads refresh every ten seconds, agreement details every four seconds. The explorer shows recent blocks. Transaction links open receipt details. The site stores the theme preference locally and keeps the session token in memory.

## Verification

Run `npm run build` and `npm test` with Chrome installed and the API online. Playwright starts Vite when needed. The automated suite checks responsive layouts and signs a login challenge with a temporary account. It never requests funded keys. It does not automate MetaMask extension dialogs.

On 26 December 2026, Chrome passed five automated tests including a declined network switch and axe checks on the landing page and dashboard. A separate local browser run used an injected test provider with signing outside the browser and real Besu receipts. Agreement 4 paid the seller 1 TLT in block 5393. Agreement 5 committed synthetic evidence at block 5411, verified the downloaded bytes as the arbitrator and refunded 1 TLT at block 5412. These state-changing runs are separate from the routine browser suite.

## Network and explorer

Network refreshes the latest 20 block intervals every six seconds. Each bar links to its block. Throughput divides the block transaction count by elapsed seconds since its parent. The seal chart counts commit seals recorded in QBFT headers. Its dashed line uses the current quorum, which may differ from historical requirements after membership changes. Seal counts do not independently verify signatures or measure online nodes.

Explorer accepts a decimal block height or a full 0x-prefixed transaction hash. Follow a receipt to its block or a parent hash to the previous block. Latest blocks returns to the rolling list.
