# Pixel Billboard

A real OLED screen that anyone can take over. Draw a 128×64 picture on the site, bid USDC on Arc, and it shows
up on the screen within seconds, until someone pays a bit more. Every drawing is stored on Walrus, and the
screen checks each one against the hash that was paid for before drawing it. A history page shows every
picture ever shown.

**Live: https://pixels.posandu.com** (Arc mainnet + Walrus mainnet)

| | |
| --- | --- |
| Site | https://pixels.posandu.com (Vercel) |
| Contract | [`0x7AE2ae7A24E1B52A0289773E3cE45d1da36fDB4c`](https://explorer.arc.io/address/0x7AE2ae7A24E1B52A0289773E3cE45d1da36fDB4c) on Arc mainnet (chain 5042) |
| Bids | real USDC: 0.10 to start, +0.05 to outbid |
| Storage | Walrus mainnet through Morse; the screen reads from `aggregator.mainnet.walrus.mirai.cloud` |
| Backend | https://13-126-88-15.sslip.io (AWS Lightsail, `infra/lightsail.yaml`) |

```
web/        Vite + React site: draw, bid, live screen, history
backend/    Elysia on Bun: stores paid drawings on Walrus (via Morse), attaches blob IDs on chain, pings screens
contract/   Foundry: PixelBillboard.sol (bids, lock, blob IDs; USDC goes straight to the owner)
firmware/   PlatformIO: the ESP8266 screen
scripts/    local chain helpers
```

How a bid flows:

1. The site uploads the drawing's 1,024 bytes to the backend.
2. The wallet calls `bid(amount, sha256)` on the contract. USDC goes to the owner.
3. The backend sees the bid, stores the drawing on Walrus, reads it back, and calls `attachBlob(bidId, blobId)`.
4. Screens and the site read `screen()`, fetch the blob, and draw it only if its sha256 matches what was paid.

Bidding rules: the first bid and the outbid step are set at deploy time (`BASE_BID`, `STEP`): 0.10 USDC
and +0.05 on Arc mainnet (`0x7AE2ae7A24E1B52A0289773E3cE45d1da36fDB4c`), 2 and +1 on testnet. Nobody can bid
within 6 seconds of the last bid, and the price falls back to the first-bid price after 10 minutes with no bids.

## 1. Install

You need [Bun](https://bun.sh), [Foundry](https://getfoundry.sh), and a browser wallet (Rabby or MetaMask).
[PlatformIO](https://platformio.org/install/cli) is only needed for the firmware.

```sh
git clone --recurse-submodules <repo> && cd <repo>   # or, in an existing clone: git submodule update --init
(cd backend && bun install)
(cd web && bun install)
```

If `forge` isn't found after installing Foundry, add its folder to your PATH (in `~/.zshrc`):

```sh
export PATH="$HOME/.config/.foundry/bin:$PATH"
```

## 2. Run everything locally

No real money and no Sui or Arc accounts needed. Use three terminals, all from the repo root:

```sh
scripts/local-chain.sh 0xYourWallet     # anvil + contracts; your wallet gets 100 gas and 1,000 USDC
cd backend && bun run dev:local         # stores drawings on disk instead of Walrus
cd web && bun run dev:local             # http://localhost:5173
```

In your wallet, add the network:

| | |
| --- | --- |
| RPC | `http://127.0.0.1:8545` |
| Chain ID | `31337` |
| Currency | `USDC` |

Then draw, connect and bid. Things to know:

- `scripts/fund.sh 0xYourWallet 500` adds 500 USDC while the chain runs.
- The chain starts empty each time. After a restart, run `local-chain.sh` with your address again, and reset
  the account in your wallet's settings if transactions get stuck (it remembers the old chain's nonces).
- Delete `backend/data/local` after a restart, so the backend forgets the old chain's bids.
- `web/.env.local` holds your Arc settings (step 3) and overrides the local ones. Rename it while testing
  locally.

## 3. Arc testnet + Walrus mainnet

### Wallets and keys

You need two wallets:

- **Arc testnet (EVM).** It deploys and owns the contract, receives the bids, and pays gas. Get USDC (Arc's gas
  token too) at [faucet.circle.com](https://faucet.circle.com).
- **Sui mainnet.** It pays for Walrus storage through Morse, in real (but tiny) amounts: about a cent per
  drawing kept for a year. A few dollars of SUI, with some swapped for WAL in Slush, lasts hundreds of drawings.
  Walrus testnet works too (`MORSE_NETWORK=testnet` plus the testnet relay and aggregator), but its writes
  go down for a day at a time.

Keys live in exactly two places, and both stay out of git:

| Key | Where |
| --- | --- |
| Arc key, for deploying | Foundry's encrypted keystore: `cast wallet import deployer --interactive` |
| Arc key, for the backend (same wallet) | `backend/.env` → `ARC_PRIVATE_KEY` |
| Sui key | `backend/.env` → `MORSE_PRIVATE_KEY` |

Never put keys in `.env.example`, in `web/`, or in a commit. Use a fresh Sui wallet holding only a few dollars.

### Deploy the contract

```sh
cd contract
forge test
forge script script/Deploy.s.sol --rpc-url arc_testnet --account deployer --broadcast
```

It prints `PixelBillboard <address>` and `deploy block <n>`. You'll need both below.

### Backend

```sh
cd backend
cp .env.example .env          # fill in ARC_PRIVATE_KEY, CONTRACT_ADDRESS, MORSE_PRIVATE_KEY
bun run setup:morse           # once: creates the Morse publication + collection, writes their IDs to .env
bun run smoke:walrus          # optional: store one test frame on Walrus and read it back
bun run dev                   # http://localhost:3000
```

The backend refuses to start unless `ARC_PRIVATE_KEY` is the contract's owner.

### Web

```sh
cd web
cp .env.arc.example .env.local   # fill in VITE_CONTRACT and VITE_FROM_BLOCK (the deploy block)
bun dev
```

Add Arc to your wallet (the site offers to do it): RPC `https://rpc.testnet.arc.io`, chain ID `5042002`.

## 4. Firmware

ESP8266 + 0.96" SSD1315 OLED. Wiring and details are in [firmware/README.md](firmware/README.md).

```sh
cd firmware
cp include/secrets.example.h include/secrets.h   # WiFi name and password
pio run -t upload && pio device monitor
```

Every 5 s it reads `screen()` from the contract. When the bid changes, it fetches the blob from Walrus,
checks its sha256 against the paid hash, and draws it.

## Tests

```sh
cd contract && forge test           # contract, against a mock USDC

cd web && bun run test              # pixel format + sha256
cd web && bun run e2e               # headless browser: draw, bid, lock, verified, TAMPERED, history

cd backend && bun run typecheck
cd backend && bun run e2e:local     # real server: upload, bid, store, attach, read back, WebSocket pings
```

Both e2e suites need a fresh `anvil --block-time 1` with the local contracts deployed. Get that from
`scripts/local-chain.sh`, restarted before each suite.

## The picture format

The site, backend and firmware all share one format:

- 128×64 at 1 bit per pixel = 1,024 bytes.
- Row by row from the top-left, 16 bytes per row.
- The highest bit of each byte is the leftmost pixel, and 1 = lit.

The sha256 a bidder pays for is the hash of exactly these bytes. More detail is in each folder's README.

## Gotchas

- **Walrus refuses writes during an epoch change**, which on testnet can take a day. Paid bids wait (across
  restarts too) and get stored once it's back; `bun run scripts/wait-walrus.ts` waits until writes work again.
- **Run anvil with `--block-time 1`**, or its clock stops between transactions and the 6-second lock never
  ends. `local-chain.sh` already does this.
- **Forking Arc in Foundry can't move USDC**, because Arc's USDC uses Arc-only precompiles. Test against the
  mock locally, then on testnet.
