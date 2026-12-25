// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

contract ChainProbe {
    uint256 public immutable chainId = block.chainid;
}
