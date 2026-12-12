#!/usr/bin/env bash
# Give an address gas and MockUSDC on the local anvil chain.
#   scripts/fund.sh <address> [usdc=1000]
set -euo pipefail
export PATH="$PATH:$HOME/.config/.foundry/bin"

ADDRESS=${1:?usage: scripts/fund.sh <address> [usdc]}
USDC_AMOUNT=${2:-1000}
RPC=http://127.0.0.1:8545
USDC=0x5FbDB2315678afecb367f032d93F642f64180aa3
MINTER=0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266

cast rpc anvil_setBalance "$ADDRESS" "$(cast to-hex "$(cast to-wei 100)")" --rpc-url $RPC >/dev/null
cast send $USDC "mint(address,uint256)" "$ADDRESS" "$((USDC_AMOUNT * 1000000))" \
  --unlocked --from $MINTER --rpc-url $RPC >/dev/null
echo "$ADDRESS: $(cast balance "$ADDRESS" --ether --rpc-url $RPC) gas, $(cast call $USDC 'balanceOf(address)(uint256)' "$ADDRESS" --rpc-url $RPC | awk '{printf "%.2f", $1/1e6}') USDC"
