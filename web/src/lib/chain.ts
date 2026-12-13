import { createPublicClient, http, type Address, type Hex } from "viem";
import { chain, config } from "../config";
import { billboardAbi } from "./abi";
import { parseAbi } from "viem";

// Arc's public RPC rate-limits bursts (HTTP 429): back off and retry rather than fail the page.
// Reads issued together are folded into one Multicall3 eth_call where the chain has it.
export const publicClient = createPublicClient({
  chain,
  batch: { multicall: !!chain.contracts?.multicall3 },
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
  /** Only known when read from events (history). */
  bidTx?: Hex;
  attachTx?: Hex;
};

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

const LOG_CHUNK = 10_000n;

/** Every bid, newest first, rebuilt from the contract's events. */
export async function readHistory(): Promise<BidInfo[]> {
  const latest = await publicClient.getBlockNumber();
  const bids = new Map<number, BidInfo>();
  const blobs = new Map<number, { blobId: string; tx: Hex }>();
  const blockTimes = new Map<bigint, Promise<number>>();
  const timeOf = (blockNumber: bigint) => {
    if (!blockTimes.has(blockNumber)) {
      blockTimes.set(blockNumber, publicClient.getBlock({ blockNumber }).then((b) => Number(b.timestamp)));
    }
    return blockTimes.get(blockNumber)!;
  };

  for (let fromBlock = config.fromBlock; fromBlock <= latest; fromBlock += LOG_CHUNK) {
    const toBlock = fromBlock + LOG_CHUNK - 1n < latest ? fromBlock + LOG_CHUNK - 1n : latest;
    // one request at a time: the public RPC rate-limits bursts
    const bidLogs = await publicClient.getContractEvents({ ...board, eventName: "Bid", fromBlock, toBlock });
    const blobLogs = await publicClient.getContractEvents({ ...board, eventName: "BlobAttached", fromBlock, toBlock });
    for (const { args, blockNumber, transactionHash } of bidLogs) {
      const id = Number(args.bidId);
      bids.set(id, { id, bidder: args.bidder!, amount: args.amount!, sha256Hash: args.sha256Hash!, at: await timeOf(blockNumber), blobId: "", bidTx: transactionHash });
    }
    for (const { args, transactionHash } of blobLogs) blobs.set(Number(args.bidId), { blobId: args.blobId!, tx: transactionHash });
  }

  for (const [id, { blobId, tx }] of blobs) {
    const bid = bids.get(id);
    if (bid) Object.assign(bid, { blobId, attachTx: tx });
  }
  return [...bids.values()].sort((a, b) => b.id - a.id);
}
