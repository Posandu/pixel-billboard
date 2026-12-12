# web

Vite + React + viem. Draw a 128×64 picture, bid USDC, watch the live screen, browse the history.
The live screen and history work the way the ESP will: read the contract, fetch the blob from Walrus,
check its sha256 against what was paid, and only then draw it (otherwise: TAMPERED).

## Run against a local chain

```sh
anvil --block-time 1          # terminal 1. --block-time matters: without it the chain clock stops between txs
cd contract && forge script script/DeployLocal.s.sol --rpc-url local --broadcast \
  --unlocked --sender 0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266
cd web && bun dev             # http://localhost:5173, defaults point at the local deployment
```

In your wallet, add network `http://127.0.0.1:8545` (chain 31337) and import one of anvil's public dev keys
(accounts 0–4 hold 1,000 MockUSDC). Never use those keys anywhere real.

## Arc testnet

`cp .env.arc.example .env.local`, fill in `VITE_CONTRACT` and `VITE_FROM_BLOCK` after deploying, `bun dev`.

## Tests

```sh
bun run test                  # pixel format + sha256 (must match the backend and firmware bit for bit)
bun run e2e                   # headless browser vs a fresh `anvil --block-time 1` + DeployLocal:
                              # draw, connect, approve+bid, lock, storing → verified, TAMPERED, too-low bid, history
```

`VITE_BACKEND_URL` empty = bids still work, but nothing uploads the drawing, so it never gets stored.
