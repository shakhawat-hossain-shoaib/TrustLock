import assert from "node:assert/strict";
import test from "node:test";
import { network } from "hardhat";
import { Contract, parseEther } from "ethers";

test("fixed supply, authorized spending and balance conservation", async () => {
  const { ethers } = await network.create();
  const [owner, buyer, seller] = await ethers.getSigners();
  const token = await ethers.deployContract("TrustLockToken");
  const spender = new Contract(token.target, token.interface, buyer);
  const supply = parseEther("1000000");
  assert.equal(await token.name(), "TrustLock Token");
  assert.equal(await token.symbol(), "TLT");
  assert.equal(await token.decimals(), 18n);
  assert.equal(await token.totalSupply(), supply);
  assert.equal(await token.balanceOf(owner.address), supply);
  await assert.rejects(spender.transfer(seller.address, 1), /ERC20InsufficientBalance/);
  await assert.rejects(spender.transferFrom(owner.address, seller.address, 1), /ERC20InsufficientAllowance/);
  await token.approve(buyer.address, 10);
  await spender.transferFrom(owner.address, seller.address, 7);
  assert.equal(await token.allowance(owner.address, buyer.address), 3n);
  await assert.rejects(spender.transferFrom(owner.address, seller.address, 4), /ERC20InsufficientAllowance/);
  await token.transfer(buyer.address, 100);
  await spender.transfer(seller.address, 5);
  assert.equal(await token.balanceOf(seller.address), 12n);
  const balances = await Promise.all([owner, buyer, seller].map(s => token.balanceOf(s.address)));
  assert.equal(balances.reduce((a, b) => a + b), supply);
  assert.equal(await token.totalSupply(), supply);
});
