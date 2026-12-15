import { createPublicClient, http, type Address, type Hex } from "viem";
import { chain, config } from "../config";
import { billboardAbi } from "./abi";
import { parseAbi } from "viem";

// Arc's public RPC rate-limits bursts (HTTP 429): back off and retry rather than fail the page.
// Reads issued together are folded into one Multicall3 eth_call where the chain has it.
export const publicClient = createPublicClient({
  chain,
  // batchSize is in calldata bytes: big enough that a whole history (bids(1..N)) fits in one eth_call.
  batch: { multicall: chain.contracts?.multicall3 ? { batchSize: 32_768 } : false },
  transport: http(undefined, { retryCount: 6, retryDelay: 500 }),
});
const multicall3 = chain.contracts?.multicall3?.address;
const timestampAbi = parseAbi(["function getCurrentBlockTimestamp() view returns (uint256)"]);
const board = { address: config.contract, abi: billboardAbi } as const;

export type BidInfo = {
  id: number;
  bidder: Address;
  at: number;
  amount: bigint;
  sha256Hash: Hex;
  blobId: string;
};

export type Receipts = { bidTx: Hex | null; attachTx: Hex | null };

export type Board = {
  bidCount: number;
  minBid: bigint;
  lockedUntil: number;
  chainNow: number;
  top: BidInfo | null;
};

async function getBid(id: number): Promise<BidInfo> {
  const [bidder, at, amount, sha256Hash, blobId] = await publicClient.readContract({ ...board, functionName: "bids", args: [BigInt(id)] });
  return { id, bidder, at: Number(at), amount, sha256Hash, blobId };
}

const chainTime = async () =>
  multicall3
    ? publicClient.readContract({ address: multicall3, abi: timestampAbi, functionName: "getCurrentBlockTimestamp" })
    : (await publicClient.getBlock()).timestamp;

let topCache: BidInfo | null = null;

/** One round trip in the usual case: the four reads below share a single multicall, and the top bid's
 *  bidder and amount are only fetched again when a new bid appears. */
export async function readBoard(): Promise<Board> {
  const [count, minBid, lockedUntil, now, screen] = await Promise.all([
    publicClient.readContract({ ...board, functionName: "bidCount" }),
    publicClient.readContract({ ...board, functionName: "minBid" }),
    publicClient.readContract({ ...board, functionName: "lockedUntil" }),
    chainTime(),
    publicClient.readContract({ ...board, functionName: "screen" }),
  ]);
  const bidCount = Number(count);
  if (bidCount === 0) topCache = null;
  else if (topCache?.id !== bidCount) topCache = await getBid(bidCount);
  else if (!topCache.blobId && screen[0] === count) topCache = { ...topCache, blobId: screen[2] };
  return { bidCount, minBid, lockedUntil: Number(lockedUntil), chainNow: Number(now), top: topCache };
}

/** Every bid, newest first, read from contract state: bidCount, then bids(1..N) folded into one multicall. */
export async function readHistory(): Promise<BidInfo[]> {
  const count = Number(await publicClient.readContract({ ...board, functionName: "bidCount" }));
  const ids = Array.from({ length: count }, (_, i) => count - i);
  return Promise.all(ids.map(getBid));
}

// Transaction hashes only live in event logs. eth_getLogs is limited to 10k blocks a call and heavily
// rate-limited on Arc's public RPC, so receipts are looked up per bid, on demand, near the bid's block.
const LOG_CHUNK = 10_000n;
const LOG_GAP_MS = 1_500;
const ATTACH_CHUNKS = 3; // how far past the bid to look for its BlobAttached event

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const blockTimes = new Map<bigint, Promise<number>>();
const timeOf = (blockNumber: bigint) => {
  if (!blockTimes.has(blockNumber)) {
    blockTimes.set(blockNumber, publicClient.getBlock({ blockNumber }).then((b) => Number(b.timestamp)));
  }
  return blockTimes.get(blockNumber)!;
};

/** First block with timestamp >= ts: interpolation search, with a bisection step every other round so a
 *  bad estimate can't make it crawl. */
async function blockAt(ts: number, latest: bigint): Promise<bigint> {
  let lo = config.fromBlock;
  let hi = latest;
  if ((await timeOf(lo)) >= ts) return lo;
  if ((await timeOf(hi)) < ts) return hi;
  for (let round = 0; hi - lo > 1n; round++) {
    const [tlo, thi] = [await timeOf(lo), await timeOf(hi)];
    let mid = round % 2 || thi === tlo ? (lo + hi) / 2n : lo + (BigInt(ts - tlo) * (hi - lo)) / BigInt(thi - tlo);
    if (mid <= lo) mid = lo + 1n;
    if (mid >= hi) mid = hi - 1n;
    if ((await timeOf(mid)) < ts) lo = mid;
    else hi = mid;
  }
  return hi;
}

const receiptCache = new Map<number, Promise<Receipts>>();

/** The Bid and BlobAttached transactions for one bid. */
export function readReceipts(bid: BidInfo): Promise<Receipts> {
  if (!receiptCache.has(bid.id)) {
    const p = findReceipts(bid);
    receiptCache.set(bid.id, p);
    p.catch(() => receiptCache.delete(bid.id)); // let a failed lookup be retried
  }
  return receiptCache.get(bid.id)!;
}

async function findReceipts(bid: BidInfo): Promise<Receipts> {
  const latest = await publicClient.getBlockNumber();
  const start = await blockAt(bid.at, latest);
  const args = { bidId: BigInt(bid.id) };
  const end = (from: bigint) => (from + LOG_CHUNK - 1n < latest ? from + LOG_CHUNK - 1n : latest);

  // the bid's block is the first with timestamp == at (several blocks can share a second)
  const bidLogs = await publicClient.getContractEvents({ ...board, eventName: "Bid", args, fromBlock: start, toBlock: end(start) });
  const bidTx = bidLogs[0]?.transactionHash ?? null;
  if (!bid.blobId) return { bidTx, attachTx: null };

  let attachTx: Hex | null = null;
  for (let i = 0n, from = bidLogs[0]?.blockNumber ?? start; i < ATTACH_CHUNKS && from <= latest && !attachTx; i++, from += LOG_CHUNK) {
    await sleep(LOG_GAP_MS);
    const logs = await publicClient.getContractEvents({ ...board, eventName: "BlobAttached", args, fromBlock: from, toBlock: end(from) });
    attachTx = logs[0]?.transactionHash ?? null;
  }
  return { bidTx, attachTx };
}
