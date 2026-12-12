// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test} from "forge-std/Test.sol";

interface IArcUSDC {
    function decimals() external view returns (uint8);
    function nonces(address) external view returns (uint256);
    function DOMAIN_SEPARATOR() external view returns (bytes32);
}

/// Checks against the REAL Arc testnet USDC, on a local fork (nothing is sent to Arc).
/// Skipped by default; run with:  FORK=true forge test --match-path 'test/fork/*'
contract ArcUsdcForkTest is Test {
    IArcUSDC constant USDC = IArcUSDC(0x3600000000000000000000000000000000000000);

    function setUp() public {
        if (!vm.envOr("FORK", false)) {
            vm.skip(true);
            return;
        }
        vm.createSelectFork("arc_testnet");
    }

    function test_ChainIsArcTestnet() public view {
        assertEq(block.chainid, 5042002);
    }

    /// Our contracts assume these; if Circle changes them, this fails first.
    /// NOTE: transfers and isBlacklisted() call Arc-only precompiles (e.g. 0x1800…0001)
    /// that Foundry's EVM doesn't implement, so they revert on a fork. Test those
    /// behaviours with MockUSDC locally, and for real on Arc testnet.
    function test_UsdcMatchesOurAssumptions() public view {
        assertEq(USDC.decimals(), 6, "ERC-20 interface should be 6 decimals");
        assertTrue(USDC.DOMAIN_SEPARATOR() != bytes32(0), "permit should be supported");
        USDC.nonces(address(this)); // reverts if permit nonces are missing
    }
}
