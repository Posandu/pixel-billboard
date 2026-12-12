// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Script, console} from "forge-std/Script.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {MockUSDC} from "../test/mocks/MockUSDC.sol";
import {PixelBillboard} from "../src/PixelBillboard.sol";

/// Local anvil only. Deploys MockUSDC + PixelBillboard (owner = anvil account 0) and gives accounts 0-4 1,000 USDC.
///   forge script script/DeployLocal.s.sol --rpc-url local --broadcast --unlocked --sender 0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266
contract DeployLocal is Script {
    function run() external {
        address[5] memory devs = [
            0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266,
            0x70997970C51812dc3A010C7d01b50e0d17dc79C8,
            0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC,
            0x90F79bf6EB2c4f870365E785982E1f101E93b906,
            0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65
        ];
        vm.startBroadcast();
        MockUSDC usdc = new MockUSDC();
        for (uint256 i; i < devs.length; i++) {
            usdc.mint(devs[i], 1_000e6);
        }
        PixelBillboard board = new PixelBillboard(IERC20(address(usdc)));
        vm.stopBroadcast();
        console.log("MockUSDC      ", address(usdc));
        console.log("PixelBillboard", address(board));
    }
}
