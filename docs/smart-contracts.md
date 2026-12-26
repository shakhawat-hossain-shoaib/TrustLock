# TrustLock contracts

Use Node 22.22 or a compatible current LTS with npm. From contracts run `npm ci`, `npm run check` and `npm test`. Hardhat 3 uses the pinned local Solidity compiler targeting London. The ethers plugin provides isolated test networks. See the [Hardhat configuration reference](https://hardhat.org/docs/reference/configuration).

On the original zero-fee devnet, initialize the encrypted application wallets and authorize the deployer first. Run `npm run deploy` from contracts to verify chain identity. The script signs locally and records each ABI, address and receipt height under ignored networks/devnet/deployments. It refuses to overwrite existing records. Back up that directory with the network. The initial ChainProbe read back chain 202613 at deployment block 4958.
