// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test} from "forge-std/Test.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {PixelBillboard} from "../src/PixelBillboard.sol";
import {MockUSDC} from "./mocks/MockUSDC.sol";

contract PixelBillboardTest is Test {
    MockUSDC usdc;
    PixelBillboard board;
    address alice = makeAddr("alice");
    address bob = makeAddr("bob");
    bytes32 constant A = keccak256("drawing A");
    bytes32 constant B = keccak256("drawing B");

    function setUp() public {
        vm.warp(1_000_000);
        usdc = new MockUSDC();
        board = new PixelBillboard(IERC20(address(usdc)), 2e6, 1e6); // this test contract is the owner
        for (uint256 i; i < 2; i++) {
            address who = i == 0 ? alice : bob;
            usdc.mint(who, 100e6);
            vm.prank(who);
            usdc.approve(address(board), type(uint256).max);
        }
    }

    function _bid(address who, uint256 amount, bytes32 h) internal {
        vm.prank(who);
        board.bid(amount, h);
    }

    function test_BidPaysOwner() public {
        _bid(alice, 2e6, A);
        assertEq(usdc.balanceOf(address(this)), 2e6);
        (uint256 id, bytes32 h, string memory blob) = board.screen();
        assertEq(id, 1);
        assertEq(h, A);
        assertEq(blob, "");
    }

    function test_MinimumAndStep() public {
        vm.expectRevert(abi.encodeWithSelector(PixelBillboard.BidTooLow.selector, 2e6));
        _bid(alice, 1.99e6, A);
        _bid(alice, 5e6, A);
        vm.warp(vm.getBlockTimestamp() + 6);
        vm.expectRevert(abi.encodeWithSelector(PixelBillboard.BidTooLow.selector, 6e6));
        _bid(bob, 5.99e6, B);
        _bid(bob, 6e6, B);
    }

    function test_SixSecondLock() public {
        _bid(alice, 2e6, A);
        uint256 until = vm.getBlockTimestamp() + 6;
        vm.warp(until - 1);
        vm.expectRevert(abi.encodeWithSelector(PixelBillboard.Locked.selector, until));
        _bid(bob, 10e6, B);
        vm.warp(until);
        _bid(bob, 3e6, B);
    }

    function test_PriceResetsAfterTenMinutes() public {
        _bid(alice, 5e6, A);
        vm.warp(vm.getBlockTimestamp() + 10 minutes);
        assertEq(board.minBid(), 2e6);
    }

    function test_AttachBlob() public {
        _bid(alice, 2e6, A);
        board.attachBlob(1, "blob-1");
        (,, string memory blob) = board.screen();
        assertEq(blob, "blob-1");

        vm.expectRevert(PixelBillboard.AlreadyAttached.selector);
        board.attachBlob(1, "blob-2");
        vm.expectRevert(PixelBillboard.UnknownBid.selector);
        board.attachBlob(2, "blob-2");
    }

    function test_OnlyOwnerAttaches() public {
        _bid(alice, 2e6, A);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, alice));
        board.attachBlob(1, "fake");
    }

    function test_CustomPrices() public {
        PixelBillboard cheap = new PixelBillboard(IERC20(address(usdc)), 0.1e6, 0.05e6);
        vm.prank(alice);
        usdc.approve(address(cheap), type(uint256).max);
        vm.prank(alice);
        cheap.bid(0.1e6, A);
        assertEq(cheap.minBid(), 0.15e6);
    }

    function test_RejectsZeroPrices() public {
        vm.expectRevert(PixelBillboard.BadPrices.selector);
        new PixelBillboard(IERC20(address(usdc)), 0, 1e6);
    }
}
