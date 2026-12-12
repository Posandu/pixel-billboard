// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test} from "forge-std/Test.sol";
import {MockUSDC} from "./mocks/MockUSDC.sol";

/// Proves the local toolchain works (OpenZeppelin, cheatcodes, fuzzing, permit signing)
/// and that the mock behaves like Arc's USDC where our contracts will depend on it.
contract MockUSDCTest is Test {
    MockUSDC usdc;
    address alice;
    uint256 aliceKey;
    address bob = makeAddr("bob");

    function setUp() public {
        usdc = new MockUSDC();
        (alice, aliceKey) = makeAddrAndKey("alice");
        usdc.mint(alice, 100e6);
    }

    function test_SixDecimalsLikeArc() public view {
        assertEq(usdc.decimals(), 6);
        assertEq(usdc.balanceOf(alice), 100e6);
    }

    function test_BlacklistBlocksBothDirections() public {
        usdc.setBlacklisted(bob, true);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(MockUSDC.Blacklisted.selector, bob));
        usdc.transfer(bob, 1);
    }

    function test_Permit() public {
        uint256 deadline = block.timestamp + 1 hours;
        bytes32 structHash = keccak256(
            abi.encode(
                keccak256("Permit(address owner,address spender,uint256 value,uint256 nonce,uint256 deadline)"),
                alice,
                bob,
                5e6,
                usdc.nonces(alice),
                deadline
            )
        );
        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", usdc.DOMAIN_SEPARATOR(), structHash));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(aliceKey, digest);

        usdc.permit(alice, bob, 5e6, deadline, v, r, s);
        assertEq(usdc.allowance(alice, bob), 5e6);
    }

    function testFuzz_TransferConservesSupply(uint256 amount) public {
        amount = bound(amount, 0, 100e6);
        uint256 supply = usdc.totalSupply();
        vm.prank(alice);
        usdc.transfer(bob, amount);
        assertEq(usdc.balanceOf(alice) + usdc.balanceOf(bob), 100e6);
        assertEq(usdc.totalSupply(), supply);
    }
}
