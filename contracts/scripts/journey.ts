import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Contract, Wallet, id, parseEther } from "ethers";
import { address, deployed, provider, root, zeroFee } from "./lab.ts";

async function journey() {
  const mode = process.argv[2];
  assert(["release", "refund", "dispute"].includes(mode));
  assert.equal((await provider.getNetwork()).chainId, 202613n);
  const escrow = deployed("Escrow");
  const token = deployed("TrustLockToken");
  const actor = async (role: string, contract = escrow) => {
    const wallet = await Wallet.fromEncryptedJson(
      readFileSync(root + "/wallets/" + role + ".json", "utf8"),
      readFileSync(root + "/wallet-password", "utf8"),
    );
    assert.equal(wallet.address, address(role));
    return new Contract(
      contract.target,
      contract.interface,
      wallet.connect(provider),
    );
  };
  const buyer = await actor("buyer"),
    seller = await actor("seller");
  const buyerBefore = await token.balanceOf(address("buyer"));
  const lockedBefore = await escrow.locked();
  const before = await token.balanceOf(address("seller"));
  const amount = parseEther("1");
  const now = (await provider.getBlock("latest"))!.timestamp;
  const send = async (
    contract: Contract,
    method: string,
    ...args: unknown[]
  ) => {
    const tx = await contract[method](...args, zeroFee);
    const receipt = await tx.wait(1, 90000);
    assert.equal(receipt?.status, 1);
    console.log(method, receipt.blockNumber);
    return receipt;
  };
  const created = await send(
    buyer,
    "create",
    address("seller"),
    address("arbitrator"),
    id("TrustLock lab " + mode + " " + now),
    amount,
    now + 3600,
    now + 7200,
  );
  const n = escrow.interface.parseLog(created.logs[0])!.args.id;
  await send(seller, "accept", n);
  await send(await actor("buyer", token), "approve", escrow.target, amount);
  await send(buyer, "fund", n);
  await send(seller, "deliver", n);
  if (mode === "release") await send(buyer, "confirm", n);
  else {
    await send(buyer, "dispute", n);
    if (mode === "dispute") {
      console.log("Disputed", n);
      return;
    }
    await send(await actor("arbitrator"), "resolve", n, false);
  }
  assert.equal(await escrow.locked(), lockedBefore);
  assert.equal(await token.balanceOf(address("buyer")),
    mode === "release" ? buyerBefore - amount : buyerBefore);
  assert.equal((await escrow.agreement(n)).state, mode === "release" ? 5n : 6n);
  assert.equal(
    await token.balanceOf(address("seller")),
    mode === "release" ? before + amount : before,
  );
}
journey()
  .catch((e) => {
    console.error(e.shortMessage ?? e.message);
    process.exitCode = 1;
  })
  .finally(() => provider.destroy());
