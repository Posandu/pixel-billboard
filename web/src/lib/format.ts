export const usdc = (amount: bigint) => (Number(amount) / 1e6).toFixed(2);
export const short = (address: string) => `${address.slice(0, 6)}…${address.slice(-4)}`;

import { config } from "../config";
/** Explorer link, or null when no explorer is configured (local anvil). */
export const explorer = (kind: "tx" | "address", id: string) => (config.explorer ? `${config.explorer.replace(/\/$/, "")}/${kind}/${id}` : null);
export const blobUrl = (blobId: string) => `${config.aggregator}/v1/blobs/${encodeURIComponent(blobId)}`;
