import { createPublicClient, http, type Address, type Hex } from "viem";
import { chain, config } from "../config";
import { billboardAbi } from "./abi";
import { FRAME_BYTES, sha256Hex } from "./pixels";

export const publicClient = createPublicClient({ chain, transport: http(config.rpcUrl) });

export type BidInfo = {
  id: number;
  bidder: Address;
  at: number; // unix seconds
  amount: bigint; // USDC, 6 decimals
  sha256Hash: Hex;
  blobId: string; // "" until the backend stores it
};

export type Board = {
  bidCount: number;
  minBid: bigint;
  lockedUntil: number;
  chainNow: number; // latest block's timestamp, for countdowns against chain time
  top: BidInfo | null;
};

const read = <T,>(functionName: string, args: readonly unknown[] = []) =>
  publicClient.readContract({ address: config.contract, abi: billboardAbi, functionName, args } as never) as Promise<T>;

export async function getBid(id: number): Promise<BidInfo> {
  const [bidder, at, amount, sha256Hash, blobId] = await read<[Address, bigint, bigint, Hex, string]>("bids", [BigInt(id)]);
  return { id, bidder, at: Number(at), amount, sha256Hash, blobId };
}

export async function readBoard(): Promise<Board> {
  const [count, minBid, lockedUntil, block] = await Promise.all([
    read<bigint>("bidCount"),
    read<bigint>("minBid"),
    read<bigint>("lockedUntil"),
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

// ------------------------------------------------------------------ Walrus

export type Verified =
  | { status: "ok"; bytes: Uint8Array }
  | { status: "tampered"; got: string }
  | { status: "unavailable"; reason: string };

const blobCache = new Map<string, Promise<Verified>>();

/** Fetch a blob from the Walrus aggregator and check it hashes to what was paid for. Never trust it otherwise. */
export function fetchVerified(blobId: string, paidSha: Hex): Promise<Verified> {
  const key = `${blobId}:${paidSha}`;
  let p = blobCache.get(key);
  if (!p) {
    p = (async (): Promise<Verified> => {
      try {
        const res = await fetch(`${config.aggregator}/v1/blobs/${encodeURIComponent(blobId)}`);
        if (!res.ok) return { status: "unavailable", reason: `aggregator answered ${res.status}` };
        const bytes = new Uint8Array(await res.arrayBuffer());
        const sha = await sha256Hex(bytes);
        if (bytes.length !== FRAME_BYTES || sha.toLowerCase() !== paidSha.toLowerCase()) {
          return { status: "tampered", got: `${bytes.length} bytes, sha256 ${sha.slice(0, 10)}…` };
        }
        return { status: "ok", bytes };
      } catch (e) {
        return { status: "unavailable", reason: (e as Error).message };
      }
    })();
    // Retry transient failures next time instead of caching them forever.
    p.then((v) => v.status === "unavailable" && blobCache.delete(key));
    blobCache.set(key, p);
  }
  return p;
}

// ------------------------------------------------------------------ history

const CHUNK = 10_000n; // some RPCs cap eth_getLogs ranges

/** Every bid ever, newest first, with blob IDs from BlobAttached events. Straight from chain logs. */
export async function readHistory(): Promise<BidInfo[]> {
  const latest = await publicClient.getBlockNumber();
  const bidEvent = billboardAbi.find((x) => x.type === "event" && x.name === "Bid")!;
  const blobEvent = billboardAbi.find((x) => x.type === "event" && x.name === "BlobAttached")!;
  const bids = new Map<number, BidInfo>();
  const blobs = new Map<number, string>();
  const blockTimes = new Map<bigint, number>();

  for (let from = config.fromBlock; from <= latest; from += CHUNK) {
    const to = from + CHUNK - 1n > latest ? latest : from + CHUNK - 1n;
    const [bidLogs, blobLogs] = await Promise.all([
      publicClient.getLogs({ address: config.contract, event: bidEvent as never, fromBlock: from, toBlock: to }),
      publicClient.getLogs({ address: config.contract, event: blobEvent as never, fromBlock: from, toBlock: to }),
    ]);
    for (const l of bidLogs as unknown as { args: { bidId: bigint; bidder: Address; amount: bigint; sha256Hash: Hex }; blockNumber: bigint }[]) {
      if (!blockTimes.has(l.blockNumber)) {
        blockTimes.set(l.blockNumber, Number((await publicClient.getBlock({ blockNumber: l.blockNumber })).timestamp));
      }
      const id = Number(l.args.bidId);
      bids.set(id, { id, bidder: l.args.bidder, amount: l.args.amount, sha256Hash: l.args.sha256Hash, at: blockTimes.get(l.blockNumber)!, blobId: "" });
    }
    for (const l of blobLogs as unknown as { args: { bidId: bigint; blobId: string } }[]) blobs.set(Number(l.args.bidId), l.args.blobId);
  }
  for (const [id, blobId] of blobs) {
    const b = bids.get(id);
    if (b) b.blobId = blobId;
  }
  return [...bids.values()].sort((a, b) => b.id - a.id);
}

// ------------------------------------------------------------------ formatting

export const usdc = (n: bigint) => (Number(n) / 1e6).toFixed(2);
export const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
