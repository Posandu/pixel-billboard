#!/usr/bin/env bash
# Start anvil, deploy MockUSDC + PixelBillboard, and fund the given addresses. Ctrl+C stops the chain.
#   scripts/local-chain.sh [address...]
set -euo pipefail
export PATH="$PATH:$HOME/.config/.foundry/bin"
ROOT=$(cd "$(dirname "$0")/.." && pwd)

anvil --block-time 1 --silent &
ANVIL=$!
trap 'kill $ANVIL 2>/dev/null' EXIT
until cast chain-id --rpc-url http://127.0.0.1:8545 >/dev/null 2>&1; do sleep 0.2; done

(cd "$ROOT/contract" && forge script script/DeployLocal.s.sol --rpc-url local --broadcast \
  --unlocked --sender 0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266 >/dev/null)
echo "anvil on http://127.0.0.1:8545 (chain 31337)"

for address in "$@"; do "$ROOT/scripts/fund.sh" "$address"; done
wait $ANVIL
