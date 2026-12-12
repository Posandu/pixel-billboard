# contract

`src/PixelBillboard.sol`. You (the deployer) are the owner: every bid's USDC goes straight to you, and only you
(the backend, using your key) can attach Walrus blob IDs.

- `bid(amount, sha256)` after approving USDC. First bid 0.10 USDC; then +0.01, but not within 6 s of the last
  bid; back to 0.10 after 10 min with no bids.
- `attachBlob(bidId, blobId)`: owner only, once per bid.
- `screen()` → `(bidId, sha256Hash, blobId)` for the ESP; `bids(id)`, `minBid()`, `lockedUntil()` for the site.
- Events `Bid` and `BlobAttached` for the history page.

## Commands

```sh
forge test                                     # tests, against MockUSDC
anvil --block-time 1                           # local chain (another terminal); block-time keeps the clock moving
forge script script/DeployLocal.s.sol --rpc-url local --broadcast \
  --unlocked --sender 0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266
# fresh anvil: MockUSDC 0x5FbDB2315678afecb367f032d93F642f64180aa3, PixelBillboard 0x0165878A594ca255338adfa4d48449f69242Eb8F
# owner = anvil account 0; accounts 0-4 have 1,000 USDC

# Arc testnet (gas and bids are both USDC: https://faucet.circle.com)
cast wallet import deployer --interactive      # once; key stays in Foundry's encrypted keystore
forge script script/Deploy.s.sol --rpc-url arc_testnet --account deployer --broadcast
```

## Arc notes

- RPC `https://rpc.testnet.arc.io`, chain ID 5042002. USDC is `0x3600…0000`, 6 decimals.
- Forking Arc locally can't move USDC (Arc-only precompiles), so test against MockUSDC / anvil, then on testnet.
