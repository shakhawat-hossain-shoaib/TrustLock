import assert from "node:assert/strict";
import test from "node:test";
import { network } from "hardhat";

test("probe records the deployment chain", async () => {
  const { ethers } = await network.create();
  const probe = await ethers.deployContract("ChainProbe");
  assert.equal(await probe.chainId(), (await ethers.provider.getNetwork()).chainId);
});
