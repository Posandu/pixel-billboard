// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Script, console} from "forge-std/Script.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {PixelBillboard} from "../src/PixelBillboard.sol";

/// Arc testnet or mainnet (USDC sits at the same address on both); the deployer becomes the owner.
/// Prices in USDC base units (6 decimals), defaulting to 2 USDC + 1 per outbid:
///   BASE_BID=100000 STEP=50000 forge script script/Deploy.s.sol --rpc-url <rpc> --account deployer --broadcast
contract Deploy is Script {
    function run() external {
        uint256 baseBid = vm.envOr("BASE_BID", uint256(2_000_000));
        uint256 step = vm.envOr("STEP", uint256(1_000_000));
        vm.startBroadcast();
        PixelBillboard board =
            new PixelBillboard(IERC20(0x3600000000000000000000000000000000000000), baseBid, step);
        vm.stopBroadcast();
        console.log("PixelBillboard", address(board));
        console.log("deploy block  ", block.number);
        console.log("first bid     ", baseBid);
        console.log("step          ", step);
    }
}
