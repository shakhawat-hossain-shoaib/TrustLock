import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Contract, Wallet, sha256 } from "ethers";
import { address, deployed, provider, root, zeroFee } from "./lab.ts";

async function run() {
  const id = BigInt(process.argv[2]);
  const api = "http://127.0.0.1:3001/api";
  const url = api + "/escrows/" + id + "/evidence";
  const signIn = async (role: string) => {
    const wallet = await Wallet.fromEncryptedJson(
      readFileSync(root + "/wallets/" + role + ".json", "utf8"),
      readFileSync(root + "/wallet-password", "utf8"),
    );
    const post = async (path: string, body: object) =>
      (
        await fetch(api + "/auth/" + path, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        })
      ).json();
    const { id, message } = await post("nonce", { address: wallet.address });
    const proof = await post("verify", {
      id,
      signature: await wallet.signMessage(message),
    });
    assert(proof.token);
    return { wallet, headers: { Authorization: "Bearer " + proof.token } };
  };
  const escrow = deployed("Escrow");
  const a = await escrow.agreement(id);
  assert.equal((await provider.getNetwork()).chainId, 202613n);
  assert.equal(a.buyer, address("buyer"));
  assert.equal(a.arbitrator, address("arbitrator"));
  assert.equal(a.amount, 10n ** 18n);
  assert.equal(a.state, 4n);
  const buyer = await signIn("buyer");
  const arb = await signIn("arbitrator");
  const other = await signIn("auditor");
  const write = new Contract(
    escrow.target,
    escrow.interface,
    buyer.wallet.connect(provider),
  );
  assert.equal((await fetch(url, { headers: other.headers })).status, 403);
  for (const text of ["synthetic delivery note", "synthetic return note"]) {
    const data = Buffer.from(text);
    const hash = sha256(data);
    const upload = () =>
      fetch(url, {
        method: "POST",
        headers: { ...buyer.headers, "Content-Type": "text/plain" },
        body: data,
      });
    assert.equal((await upload()).status, 409);
    await (await write.submitEvidence(id, hash, zeroFee)).wait(1, 90000);
    const response = await upload();
    assert.equal(response.status, 201);
    const file = (await response.json()).id;
    const download = await fetch(url + "/" + file, { headers: arb.headers });
    assert.equal(sha256(new Uint8Array(await download.arrayBuffer())), hash);
    assert.equal(
      (await fetch(url + "/" + file, { headers: other.headers })).status,
      403,
    );
    console.log("Verified", text);
  }
  const decision = new Contract(
    escrow.target,
    escrow.interface,
    arb.wallet.connect(provider),
  );
  await (await decision.resolve(id, false, zeroFee)).wait(1, 90000);
  assert.equal((await escrow.agreement(id)).state, 6n);
  for (const { headers } of [buyer, arb, other])
    await fetch(api + "/auth/logout", { method: "POST", headers });
}
run()
  .catch((e) => {
    console.error(e.shortMessage ?? e.message);
    process.exitCode = 1;
  })
  .finally(() => provider.destroy());
