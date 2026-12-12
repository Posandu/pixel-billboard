// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {ERC20Permit} from "@openzeppelin/contracts/token/ERC20/extensions/ERC20Permit.sol";

/// @notice LOCAL TESTING ONLY. Mimics the parts of Arc's USDC ERC-20 interface
/// (0x3600000000000000000000000000000000000000) that matter to our contracts:
/// 6 decimals, EIP-2612 permit, and Circle's blacklist (transfers to or from a
/// blacklisted address revert). Anyone can mint; never deploy this anywhere real.
contract MockUSDC is ERC20, ERC20Permit {
    mapping(address => bool) public isBlacklisted;

    error Blacklisted(address account);

    constructor() ERC20("USD Coin", "USDC") ERC20Permit("USD Coin") {}

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }

    function setBlacklisted(address account, bool blocked) external {
        isBlacklisted[account] = blocked;
    }

    function _update(address from, address to, uint256 value) internal override {
        if (isBlacklisted[from]) revert Blacklisted(from);
        if (isBlacklisted[to]) revert Blacklisted(to);
        super._update(from, to, value);
    }
}
