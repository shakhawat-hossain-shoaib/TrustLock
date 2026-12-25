import assert from "node:assert/strict";
import test from "node:test";
import { network } from "hardhat";
import { Contract, id, ZeroAddress, ZeroHash } from "ethers";

async function setup(asset = "TrustLockToken") {
  const { ethers } = await network.create();
  const [buyer, seller, arb, other] = await ethers.getSigners();
  const token = await ethers.deployContract(asset);
  const e = await ethers.deployContract("Escrow", [token.target]);
  const s = new Contract(e.target, e.interface, seller);
  const a = new Contract(e.target, e.interface, arb);
  const x = new Contract(e.target, e.interface, other);
  const d = (await ethers.provider.getBlock("latest"))!.timestamp + 1000;
  const r = d + 1000;
  const create = async (amount = 100) => {
    await e.create(seller.address, arb.address, id("terms"), amount, d, r);
    return await e.count();
  };
  const fund = async (amount = 100) => {
    const n = await create(amount);
    await s.accept(n);
    await token.approve(e.target, amount);
    await e.fund(n);
    return n;
  };
  const at = (t: number) => ethers.provider.send("evm_setNextBlockTimestamp", [t]);
  return { e, s, a, x, token, buyer, seller, arb, d, r, at, create, fund };
}

test("reject invalid participants, terms and deadlines", async () => {
  const {e, buyer, seller, arb, d, r} = await setup();
  for (const who of [ZeroAddress, buyer.address, arb.address, e.target]) {
    await assert.rejects(e.create(who, arb.address, id("t"), 1, d, r), /Invalid/);
  }
  await assert.rejects(e.create(seller.address, arb.address, ZeroHash, 1, d, r), /Invalid/);
  await assert.rejects(e.create(seller.address, arb.address, id("t"), 0, d, r), /Invalid/);
  await assert.rejects(e.create(seller.address, arb.address, id("t"), 1, d, d), /Deadline/);
  await assert.rejects(e.agreement(0), /Invalid/);
});

test("cancellation, failed funding rollback and actor checks", async () => {
  const {e, s, x, create} = await setup();
  await create();
  await assert.rejects(x.accept(1), /Unauthorized/);
  await assert.rejects(e.fund(1), /WrongState/);
  await s.accept(1);
  await assert.rejects(s.fund(1), /Unauthorized/);
  await assert.rejects(e.fund(1), /ERC20InsufficientAllowance/);
  assert.equal(await e.locked(), 0n);
  await e.cancel(1);
  assert.equal((await e.agreement(1)).state, 7n);
  await assert.rejects(e.fund(1), /WrongState/);
});

test("delivery and settlement are isolated and final", async () => {
  const {e, s, x, token, seller, fund} = await setup();
  await fund();
  await fund(250);
  await assert.rejects(e.cancel(1), /WrongState/);
  await assert.rejects(e.confirm(1), /WrongState/);
  await assert.rejects(x.deliver(1), /Unauthorized/);
  await s.deliver(1);
  await assert.rejects(s.confirm(1), /Unauthorized/);
  await e.confirm(1);
  await assert.rejects(e.confirm(1), /WrongState/);
  assert.equal(await token.balanceOf(seller.address), 100n);
  assert.equal(await e.locked(), 250n);
  assert.equal(await token.balanceOf(e.target), 250n);
});

test("only assigned arbitrator decides disputed funds", async () => {
  const {e, s, a, x, fund, token, seller} = await setup();
  for (const release of [false, true]) {
    const n = await fund();
    await assert.rejects(x.dispute(n), /Unauthorized/);
    await s.dispute(n);
    await e.submitEvidence(n, id("one"));
    await s.submitEvidence(n, id("two"));
    await assert.rejects(e.submitEvidence(n, id("one")), /Invalid/);
    await assert.rejects(x.submitEvidence(n, id("three")), /Unauthorized/);
    await assert.rejects(e.resolve(n, true), /Unauthorized/);
    await a.resolve(n, release);
    assert.equal((await e.agreement(n)).state, release ? 5n : 6n);
    await assert.rejects(a.resolve(n, !release), /WrongState/);
  }
  assert.equal(await token.balanceOf(seller.address), 100n);
  assert.equal(await e.locked(), 0n);
});

test("deadline equality closes delivery, review and arbitration", async () => {
  const {e, s, a, x, d, r, at, fund} = await setup();
  await fund(); await fund(); await fund();
  await s.deliver(2);
  await e.dispute(3);
  await assert.rejects(x.expire(1), /Deadline/);
  await at(d);
  await assert.rejects(s.deliver(1), /Deadline/);
  await x.expire(1);
  await at(r);
  await assert.rejects(e.dispute(2), /Deadline/);
  await x.expire(2);
  await at(Number((await e.agreement(3)).arbitrationBy));
  await assert.rejects(a.resolve(3, true), /Deadline/);
  await x.expire(3);
  assert.deepEqual(await Promise.all([1,2,3].map(async n => (await e.agreement(n)).state)), [6n,5n,6n]);
  assert.equal(await e.locked(), 0n);
});

test("cross-function callback is blocked while funding", async () => {
  const {token, fund} = await setup("CallbackToken");
  await fund();
  assert.equal(await token.blocked(), true);
});

test("seeded amounts and settlement order conserve locked funds", async () => {
  const {e, s, a, fund, token} = await setup();
  let seed = 191;
  let sum = 0n;
  const amounts = [];
  for (let i = 0; i < 24; i++) {
    seed = (seed * 48271) % 2147483647;
    await fund(seed);
    amounts.push(BigInt(seed));
    sum += BigInt(seed);
    assert.equal(await e.locked(), sum);
  }
  for (let i = 0; i < 24; i++) {
    const n = (i * 7) % 24 + 1;
    await s.deliver(n);
    if (n % 3 === 0) await e.confirm(n);
    else { await e.dispute(n); await a.resolve(n, n % 2 === 0); }
    sum -= amounts[n-1];
    assert.equal(await e.locked(), sum);
    assert.equal(await token.balanceOf(e.target), sum);
  }
});
