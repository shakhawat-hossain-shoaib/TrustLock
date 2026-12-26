import { readFileSync } from "node:fs";
import { Contract, ZeroAddress, formatUnits, getAddress, keccak256 } from "ethers";
import { address, artifact, deployer, provider, read, root, zeroFee } from "./lab.ts";
import { Refused, requireLab, reserve, units } from "./distribution-guards.ts";

async function main() {
  const input = JSON.parse(readFileSync(0, "utf8"));
  const config = read(root + "/config/network.json");
  const record = read(root + "/deployments/TrustLockToken.json");
  const build = artifact("TrustLockToken");
  const head = await provider.getBlock("latest");
  requireLab(config.chainId === 202613 && (config.base ?? 9544) === 9544 &&
    record.chainId === 202613 && (await provider.getNetwork()).chainId === 202613n &&
    head?.baseFeePerGas === 0n, "Wrong network or fee configuration");
  const contract = getAddress(record.address);
  requireLab(build.deployedBytecode !== "0x" &&
    await provider.getCode(contract) === build.deployedBytecode, "TLT bytecode mismatch");
  const token = new Contract(contract, build.abi, provider);
  const from = address("deployer");
  const decimals = Number(await token.decimals());
  const supply = units("1000000", decimals);
  const mint = await token.queryFilter(token.filters.Transfer(ZeroAddress), record.block, record.block);
  requireLab(mint.length === 1 && "args" in mint[0] && mint[0].args.to === from &&
    mint[0].args.value === supply && await token.totalSupply() === supply &&
    await token.name() === "TrustLock Token" && await token.symbol() === "TLT",
    "Unexpected token, supply or original recipient");
  const fmt = (v: bigint) => formatUnits(v, decimals);
  const balance = (who: string, blockTag: number): Promise<bigint> =>
    token.balanceOf(who, { blockTag });
  console.log("Chain 202613 | TLT", contract, "| decimals", decimals, "| block", head.number);
  const to = input.to && getAddress(input.to);
  if (input.command === "list-token-balances" || input.command === "token-balance") {
    const wallets: Record<string,string> = to ? {account: to} : input.wallets;
    for (const [role, who] of Object.entries(wallets)) {
      const status = input.allowed?.includes(who) ? "allowed" : "not listed";
      console.log(role, who, fmt(await balance(who, head.number)), "TLT", status);
    }
    return;
  }
  requireLab(input.command === "transfer-token" && to && to !== from && to !== ZeroAddress &&
    to !== contract && input.allowed?.includes(from) && input.allowed.includes(to),
    "Expected distinct authorized sender and recipient");
  const amount = units(input.amount, decimals);
  const validators = await provider.send("qbft_getValidatorsByBlockNumber", ["latest"]);
  requireLab(validators.length === config.nodes && await provider.send("eth_syncing", []) === false,
    "Unexpected validator count or syncing RPC");
  // Besu limits eth_getLogs ranges. Check past transfers even if the local journal was lost.
  for (let start = record.block; start <= head.number; start += 500) {
    const events = await token.queryFilter(token.filters.Transfer(from, to),
      start, Math.min(head.number, start + 499));
    for (const event of events) {
      requireLab("args" in event && event.args.value !== amount,
        "Matching transfer already confirmed: " + event.transactionHash);
    }
  }
  const [before, received] = await Promise.all([balance(from, head.number), balance(to, head.number)]);
  requireLab(before >= amount, "Insufficient deployer balance");
  console.log("Sender", from, fmt(before), "| Receiver", to, fmt(received), "| TLT", fmt(amount));
  const wallet = await deployer(input.password);
  const tx = await wallet.populateTransaction({
    ...zeroFee, to: contract, data: token.interface.encodeFunctionData("transfer", [to, amount]),
  });
  requireLab(tx.chainId === 202613n && wallet.address === from, "Signing identity mismatch");
  const signed = await wallet.signTransaction(tx);
  const hash = keccak256(signed);
  reserve(root + "/token-transfers", contract, from, to, amount, hash);
  console.log("Transaction hash", hash);
  const response = await provider.broadcastTransaction(signed);
  const receipt = await response.wait(1, 90000);
  requireLab(receipt?.status === 1 && receipt.hash === hash && receipt.from === from &&
    receipt.to === contract, "Receipt not confirmed. Check the recorded hash");
  const logs = receipt.logs.filter(l => l.address === contract).map(l => token.interface.parseLog(l));
  requireLab(logs.length === 1 && logs[0]?.name === "Transfer" && logs[0].args.from === from &&
    logs[0].args.to === to && logs[0].args.value === amount, "Unexpected transfer event");
  const after = await balance(from, receipt.blockNumber);
  const updated = await balance(to, receipt.blockNumber);
  requireLab(after === before - amount && updated === received + amount,
    "Confirmed, but balance deltas differ. Inspect other activity");
  console.log("Confirmed in block", receipt.blockNumber, "| Sender", fmt(after), "| Receiver", fmt(updated));
}

main().catch(error => {
  console.error(error instanceof Refused ? error.message :
    "Token operation failed. Check RPC, compiled artifacts, wallet and transfer journal before retrying.");
  process.exitCode = 1;
}).finally(() => provider.destroy());
