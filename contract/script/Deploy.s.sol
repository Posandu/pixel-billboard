// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Script, console} from "forge-std/Script.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {PixelBillboard} from "../src/PixelBillboard.sol";

/// Arc testnet. The deployer becomes the owner (gets the USDC, attaches blobs).
///   forge script script/Deploy.s.sol --rpc-url arc_testnet --account deployer --broadcast
contract Deploy is Script {
    function run() external {
        vm.startBroadcast();
        PixelBillboard board = new PixelBillboard(IERC20(0x3600000000000000000000000000000000000000));
        vm.stopBroadcast();
        console.log("PixelBillboard", address(board));
        console.log("deploy block  ", block.number);
    }
}
