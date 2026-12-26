import { Contract, formatEther, parseEther } from "ethers";
import { address, deployed, deployer, provider, zeroFee } from "./lab.ts";

async function main() {
  const token = deployed("TrustLockToken");
  if (process.argv[2] === "distribute") {
    const signer = await deployer();
    const writer = new Contract(token.target, token.interface, signer);
    for (const role of ["buyer", "seller"]) {
      const recipient = address(role);
      if (await token.balanceOf(recipient) !== 0n) throw new Error(role + " already funded");
      const tx = await writer.transfer(recipient, parseEther("10000"), zeroFee);
      const receipt = await tx.wait(1, 90000);
      if (receipt?.status !== 1) throw new Error("Distribution failed");
      console.log(role, receipt.hash);
    }
  }
  for (const role of ["deployer", "buyer", "seller", "arbitrator", "auditor"]) {
    console.log(role, formatEther(await token.balanceOf(address(role))), "TLT");
  }
}
main().catch(error => {
  console.error(error.shortMessage ?? error.message);
  process.exitCode = 1;
}).finally(() => provider.destroy());
