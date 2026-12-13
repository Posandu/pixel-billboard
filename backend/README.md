# backend

Elysia on Bun. For each paid bid it stores the drawing on Walrus (through Morse), checks it, attaches the
blob ID to the contract as the owner, and pings screens.

```
site ──POST /api/drawings (1,024 bytes)──▶ backend          kept on disk, nothing stored yet
site/wallet ──bid(amount, sha256)──▶ contract               paid
backend sees the bid ──Morse──▶ Walrus                      only now; same drawing twice = same blob
backend ──GET aggregator/v1/blobs/<id>──▶ sha256 check
backend (owner) ──attachBlob(bidId, blobId)──▶ contract
backend ──/screen WebSocket {"type":"bid",…}──▶ screens      a hint to re-read the chain, never pixels
```

## Setup (Arc testnet + Walrus testnet)

```sh
cp .env.example .env            # ARC_PRIVATE_KEY (contract owner), CONTRACT_ADDRESS, FROM_BLOCK, MORSE_PRIVATE_KEY
bun install
bun run setup:morse             # once: creates the Morse publication + "drawings" collection, writes their IDs to .env
bun run smoke:walrus            # optional: store one test frame on Walrus and read it back
bun run dev                     # http://localhost:3000
```

The Sui wallet needs a little mainnet SUI and WAL (swap SUI for WAL in Slush). Each drawing costs about a cent
kept for a year (`MORSE_EPOCHS=26`, 2-week epochs). Set `MORSE_NETWORK=testnet` plus the testnet relay and
aggregator to use free testnet storage instead, when it is up.
On start the backend checks `ARC_PRIVATE_KEY` really is the contract's owner and refuses to run otherwise.

## API

| | |
| --- | --- |
| `POST /api/drawings` | raw body, exactly 1,024 bytes → `{ sha256 }` |
| `GET /api/status` | `{ storage, contract, bidCount, open, lastPollAt, lastError }` |
| `WS /screen` | `{"type":"hello","bidId":N}` on connect, then `{"type":"bid","bidId":N,"stage":"paid"}` and `{"type":"bid","bidId":N,"stage":"stored","blobId":"…"}` |
| `GET /mock-walrus/v1/blobs/:id` | `STORAGE=local` only: the stand-in aggregator |

## Local (no Sui, no Arc)

`STORAGE=local` keeps blobs on disk and serves them at `/mock-walrus`. With `scripts/local-chain.sh` running:

```sh
bun run dev:local               # anvil contract + owner key, data in data/local; your .env is not used
bun run e2e:local               # starts the real server and checks: upload, bid, store, attach, read back,
                                # WebSocket pings, bid-before-upload, same drawing reuses its blob
```

## Notes

- Walrus refuses writes during an epoch change (`EpochChangeSync`), and occasionally the upload relay
  times out. Every upload attempt is paid for up front and can't be resumed, so the backend only waits for free
  (for the drawing, for Walrus to leave `EpochChangeSync`, for the daily cap) and gives each bid at most 3 paid
  uploads, counted across restarts. It gives up on a bid after that, or when its drawing never arrives within
  2 hours. `MAX_STORES_PER_DAY` (default 50) caps all uploads per 24 h.
- `data/` (git-ignored) holds pending drawings, the last bid seen, and sha256 → blob ID.
