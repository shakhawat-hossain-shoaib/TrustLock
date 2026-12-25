# TrustLock contracts

Use Node 22.22 or a compatible current LTS with npm. From contracts run `npm ci`, `npm run check` and `npm test`. Hardhat 3 uses the pinned local Solidity compiler targeting London. The ethers plugin provides isolated test networks. See the [Hardhat configuration reference](https://hardhat.org/docs/reference/configuration).

On the original zero-fee devnet, initialize the encrypted application wallets and authorize the deployer first. Run `npm run deploy` from contracts to verify chain identity. The script signs locally and records each ABI, address and receipt height under ignored networks/devnet/deployments. It refuses to overwrite existing records. Back up that directory with the network. The initial ChainProbe read back chain 202613 at deployment block 4958.

## Simulated TLT

Run `npm run deploy -- TrustLockToken`, then `npm run distribute` once. Use `npm run balances` for read-only inspection. The ERC-20 constructor mints exactly one million 18-decimal units of TLT to the deployer. There is no external mint operation. The deployment at block 4981 was followed by two transfers of 10,000 TLT, one to each trading role. The deployer retained 980,000 TLT.
