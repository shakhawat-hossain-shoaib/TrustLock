# TrustLock contracts

Use Node 22.22 or a compatible current LTS with npm. From contracts run `npm ci`, `npm run check` and `npm test`. Hardhat 3 uses the pinned local Solidity compiler targeting London. The ethers plugin provides isolated test networks. See the [Hardhat configuration reference](https://hardhat.org/docs/reference/configuration).

On the original zero-fee devnet, initialize the encrypted application wallets and authorize the deployer first. Run `npm run deploy` from contracts to verify chain identity. The script signs locally and records each ABI, address and receipt height under ignored networks/devnet/deployments. It refuses to overwrite existing records. Back up that directory with the network. The initial ChainProbe read back chain 202613 at deployment block 4958.

## Simulated TLT

Run `npm run deploy -- TrustLockToken`, then `npm run distribute` once. Use `npm run balances` for read-only inspection. The ERC-20 constructor mints exactly one million 18-decimal units of TLT to the deployer. There is no external mint operation. The deployment at block 4981 was followed by two transfers of 10,000 TLT, one to each trading role. The deployer retained 980,000 TLT.

## Escrow

Run `npm run deploy -- Escrow` after the token. The original devnet deployment at block 5034 uses the recorded TLT address permanently. Amounts are integer base units. Buyers approve the escrow address for the agreement amount before funding. A terms hash commits to the parties' off-chain agreement. No contract can determine physical delivery.

```mermaid
stateDiagram-v2
  [*] --> Created
  Created --> Accepted: seller accepts
  Created --> Cancelled
  Accepted --> Cancelled
  Accepted --> Funded: buyer deposits
  Funded --> Delivered: seller marks delivery
  Funded --> Refunded: delivery timeout
  Funded --> Disputed
  Delivered --> Disputed
  Delivered --> Completed: confirmation or review timeout
  Disputed --> Completed: arbitrator pays seller
  Disputed --> Refunded: ruling or arbitration timeout
```

Either trading party can cancel before funding or dispute before the applicable deadline. Both deadlines are absolute Unix seconds. At equality the timeout applies. Anyone can trigger expiry, but the recipient is fixed by state. Time alone does not execute transactions. During dispute only the assigned arbitrator can choose the outcome. After 30 days of inactivity the buyer can recover funds via expiry. This protects against indefinite lockup but exposes honest sellers to a nonresponsive arbitrator. Select an available arbitrator and allow adequate review time before acceptance.

The auditor reads public state and events and has no special transaction privileges. Participants publish only evidence commitments. No owner withdrawal or recovery mechanism exists for accidental direct token transfers. The locked counter tracks funded obligations, excluding unsolicited transfers. The design assumes standard non-rebasing TLT with no transfer fees.
