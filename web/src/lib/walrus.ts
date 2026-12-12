import type { Hex } from "viem";
import { config } from "../config";
import { FRAME_BYTES, sha256Hex } from "./pixels";

export type Verified =
  | { status: "ok"; bytes: Uint8Array }
  | { status: "tampered" }
  | { status: "unavailable"; reason: string };

const cache = new Map<string, Promise<Verified>>();

async function fetchAndCheck(blobId: string, paidSha: Hex): Promise<Verified> {
  try {
    const res = await fetch(`${config.aggregator}/v1/blobs/${encodeURIComponent(blobId)}`);
    if (!res.ok) return { status: "unavailable", reason: `aggregator answered ${res.status}` };
    const bytes = new Uint8Array(await res.arrayBuffer());
    const matches = bytes.length === FRAME_BYTES && (await sha256Hex(bytes)) === paidSha.toLowerCase();
    return matches ? { status: "ok", bytes } : { status: "tampered" };
  } catch (e) {
    return { status: "unavailable", reason: (e as Error).message };
  }
}

/** A blob is only ever shown if it hashes to what the bidder paid for. */
export function fetchVerified(blobId: string, paidSha: Hex): Promise<Verified> {
  const key = `${blobId}:${paidSha}`;
  let result = cache.get(key);
  if (!result) {
    result = fetchAndCheck(blobId, paidSha);
    result.then((v) => v.status === "unavailable" && cache.delete(key));
    cache.set(key, result);
  }
  return result;
}
