import { createRequire } from "node:module";
import { defineConfig } from "hardhat/config";
import ethers from "@nomicfoundation/hardhat-ethers";

export default defineConfig({
  plugins: [ethers],
  solidity: {
    version: "0.8.28",
    path: createRequire(import.meta.url).resolve("solc/soljson.js"),
    settings: { evmVersion: "london", optimizer: { enabled: true, runs: 200 } },
  },
  networks: {
    localhost: { type: "http", url: "http://127.0.0.1:8545" },
    besu: { type: "http", url: "http://127.0.0.1:9545", chainId: 202613, gasPrice: 0 },
  },
});
