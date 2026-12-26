import { readFileSync } from "node:fs";
import { Contract, ContractFactory, JsonRpcProvider, Wallet, getAddress } from "ethers";

export const root = process.env.LAB_ROOT ?? "../networks/devnet";
export const read = (path: string) => JSON.parse(readFileSync(path, "utf8"));
const port = (read(root + "/config/network.json").base ?? 9544) + 1;
export const provider = new JsonRpcProvider("http://127.0.0.1:" + port, undefined, { cacheTimeout: -1 });
provider.pollingInterval = 500;
export const zeroFee = { gasPrice: 0n, type: 0 };
export const address = (role: string) => getAddress(read(root + "/wallets/" + role + ".json").address);
export const artifact = (name: string) => read("artifacts/contracts/" + name + ".sol/" + name + ".json");

export async function deployer(password?: string) {
  const network = await provider.getNetwork();
  if (network.chainId !== 202613n || (await provider.getBlock("latest"))?.baseFeePerGas !== 0n)
    throw new Error("Expected zero-fee devnet");
  const wallet = await Wallet.fromEncryptedJson(
    readFileSync(root + "/wallets/deployer.json", "utf8"),
    password ?? readFileSync(root + "/wallet-password", "utf8"),
  );
  if (wallet.address !== address("deployer")) throw new Error("Deployer mismatch");
  return wallet.connect(provider);
}

export async function deploy(name: string, args: unknown[]) {
  const { abi, bytecode } = artifact(name);
  const factory = new ContractFactory(abi, bytecode, await deployer());
  const instance = await factory.deploy(...args, zeroFee);
  const receipt = await instance.deploymentTransaction()!.wait(1, 90000);
  if (receipt?.status !== 1) throw new Error("Deployment failed");
  return { address: await instance.getAddress(), block: receipt.blockNumber, abi };
}

export function deployed(name: string) {
  const item = read(root + "/deployments/" + name + ".json");
  return new Contract(item.address, item.abi, provider);
}
