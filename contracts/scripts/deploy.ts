import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { Contract } from "ethers";
import { deploy, deployed, provider, root } from "./lab.ts";

async function main() {
  const name = process.argv[2] ?? "ChainProbe";
  if (!["ChainProbe", "TrustLockToken", "Escrow"].includes(name)) throw new Error("Unknown contract");
  const dir = root + "/deployments";
  const path = dir + "/" + name + ".json";
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (existsSync(path)) throw new Error("Deployment already recorded");
  const item = await deploy(name, name === "Escrow" ? [deployed("TrustLockToken").target] : []);
  const contract = new Contract(item.address, item.abi, provider);
  if (name === "Escrow" && await contract.token() !== deployed("TrustLockToken").target) throw new Error("Token mismatch");
  if (name === "TrustLockToken" && await contract.totalSupply() !== 1_000_000n * 10n ** 18n) throw new Error("Supply mismatch");
  if (name === "ChainProbe" && await contract.chainId() !== 202613n) throw new Error("Unexpected chain");
  writeFileSync(path, JSON.stringify({ chainId: 202613, ...item }, null, 2), { flag: "wx" });
  console.log(name, item.address, "block", item.block);
}
main().catch(error => {
  console.error(error.shortMessage ?? error.message);
  process.exitCode = 1;
}).finally(() => provider.destroy());
