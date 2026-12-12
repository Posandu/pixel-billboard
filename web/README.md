# web

Vite + React + viem. Draw a 128×64 picture, bid USDC, watch the live screen, browse the history.
The live screen and history work the way the ESP will: read the contract, fetch the blob from Walrus,
check its sha256 against what was paid, and only then draw it (otherwise: TAMPERED).

## Run against a local chain

```sh
scripts/local-chain.sh 0xYourWallet   # anvil + contracts; your wallet gets 100 gas and 1,000 USDC. Ctrl+C stops it
scripts/fund.sh 0xYourWallet 500      # top up later while it runs
cd backend && bun run dev:local       # optional: stores drawings so they actually show up
cd web && bun run dev:local           # http://localhost:5173, pointed at the local backend
```

In your wallet, add network `http://127.0.0.1:8545` (chain ID 31337, currency USDC). The chain starts fresh
each time, so re-run with your address after restarting it, and reset the account's nonce in the wallet if it
complains.

## Arc testnet

`cp .env.arc.example .env.local`, fill in `VITE_CONTRACT` and `VITE_FROM_BLOCK` after deploying, `bun dev`.

## Tests

```sh
bun run test                  # pixel format + sha256 (must match the backend and firmware bit for bit)
bun run e2e                   # headless browser vs a fresh `anvil --block-time 1` + DeployLocal:
                              # draw, connect, approve+bid, lock, storing → verified, TAMPERED, too-low bid, history
```

`VITE_BACKEND_URL` empty = bids still work, but nothing uploads the drawing, so it never gets stored.
