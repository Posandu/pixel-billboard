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

The Sui wallet needs testnet SUI (faucet.sui.io) and WAL (swap at stake-wal.wal.app).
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

- Walrus testnet refuses writes during an epoch change (`EpochChangeSync`), and occasionally the upload relay
  times out. The backend retries a paid bid (backing off to once a minute) until it's stored, keeps its drawing,
  and remembers it across restarts. It only gives up on a bid whose drawing never arrives within 2 hours.
  `bun run scripts/wait-walrus.ts` waits for the epoch change to finish.
- `data/` (git-ignored) holds pending drawings, the last bid seen, and sha256 → blob ID.
