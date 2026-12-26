// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

contract CallbackToken is ERC20 {
    bool public blocked;
    constructor() ERC20("Test", "TEST") { _mint(msg.sender, 1000); }

    function transferFrom(address from, address to, uint256 amount) public override returns (bool) {
        (bool success, bytes memory result) = to.call(abi.encodeWithSignature("expire(uint256)", 1));
        blocked = !success && bytes4(result) == bytes4(keccak256("ReentrancyGuardReentrantCall()"));
        return super.transferFrom(from, to, amount);
    }
}
