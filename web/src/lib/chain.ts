import { createPublicClient, http, type Address, type Hex } from "viem";
import { chain, config } from "../config";
import { billboardAbi } from "./abi";

export const publicClient = createPublicClient({ chain, transport: http() });
const board = { address: config.contract, abi: billboardAbi } as const;

export type BidInfo = {
  id: number;
  bidder: Address;
  at: number;
  amount: bigint;
  sha256Hash: Hex;
  blobId: string;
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

export async function readBoard(): Promise<Board> {
  const [count, minBid, lockedUntil, block] = await Promise.all([
    publicClient.readContract({ ...board, functionName: "bidCount" }),
    publicClient.readContract({ ...board, functionName: "minBid" }),
    publicClient.readContract({ ...board, functionName: "lockedUntil" }),
    publicClient.getBlock(),
  ]);
  const bidCount = Number(count);
  return {
    bidCount,
    minBid,
    lockedUntil: Number(lockedUntil),
    chainNow: Number(block.timestamp),
    top: bidCount > 0 ? await getBid(bidCount) : null,
  };
}

const LOG_CHUNK = 10_000n;

/** Every bid, newest first, rebuilt from the contract's events. */
export async function readHistory(): Promise<BidInfo[]> {
  const latest = await publicClient.getBlockNumber();
  const bids = new Map<number, BidInfo>();
  const blobs = new Map<number, string>();
  const blockTimes = new Map<bigint, Promise<number>>();
  const timeOf = (blockNumber: bigint) => {
    if (!blockTimes.has(blockNumber)) {
      blockTimes.set(blockNumber, publicClient.getBlock({ blockNumber }).then((b) => Number(b.timestamp)));
    }
    return blockTimes.get(blockNumber)!;
  };

  for (let fromBlock = config.fromBlock; fromBlock <= latest; fromBlock += LOG_CHUNK) {
    const toBlock = fromBlock + LOG_CHUNK - 1n < latest ? fromBlock + LOG_CHUNK - 1n : latest;
    const [bidLogs, blobLogs] = await Promise.all([
      publicClient.getContractEvents({ ...board, eventName: "Bid", fromBlock, toBlock }),
      publicClient.getContractEvents({ ...board, eventName: "BlobAttached", fromBlock, toBlock }),
    ]);
    for (const { args, blockNumber } of bidLogs) {
      const id = Number(args.bidId);
      bids.set(id, { id, bidder: args.bidder!, amount: args.amount!, sha256Hash: args.sha256Hash!, at: await timeOf(blockNumber), blobId: "" });
    }
    for (const { args } of blobLogs) blobs.set(Number(args.bidId), args.blobId!);
  }

  for (const [id, blobId] of blobs) {
    const bid = bids.get(id);
    if (bid) bid.blobId = blobId;
  }
  return [...bids.values()].sort((a, b) => b.id - a.id);
}
