import { mkdirSync } from "node:fs";
import { join } from "node:path";
import type { Chain } from "./chain";
import type { Config } from "./config";
import type { DrawingStore } from "./drawings";
import { isFrameWithHash } from "./frame";
import type { Storage } from "./storage";

const GIVE_UP_MS = 2 * 3600_000; // Walrus testnet can refuse writes for a while, e.g. during an epoch change
const MAX_BACKOFF_MS = 60_000;
const RECOVER_LAST_BIDS = 20;

type Pending = { since: number; failures: number; nextTry: number; busy: boolean; waitingLogged: boolean };
export type ScreenMessage = { type: "bid"; bidId: number; stage: "paid" } | { type: "bid"; bidId: number; stage: "stored"; blobId: string };

const log = (msg: string) => console.log(`[processor] ${msg}`);
const newPending = (): Pending => ({ since: Date.now(), failures: 0, nextTry: 0, busy: false, waitingLogged: false });

function createState(dataDir: string) {
  mkdirSync(dataDir, { recursive: true });
  const file = Bun.file(join(dataDir, "state.json"));
  const data = { lastSeen: 0, blobBySha: {} as Record<string, string> };
  return {
    data,
    load: async () => (await file.exists()) && Object.assign(data, await file.json()),
    save: () => Bun.write(file, JSON.stringify(data, null, 2)),
  };
}

/** Stores each paid bid's drawing on Walrus, checks it, attaches the blob ID and pings screens. */
export function createProcessor(deps: {
  cfg: Config;
  chain: Chain;
  storage: Storage;
  drawings: DrawingStore;
  ping: (msg: ScreenMessage) => void;
}) {
  const { cfg, chain, storage, drawings, ping } = deps;
  const state = createState(cfg.dataDir);
  const pending = new Map<number, Pending>();
  const status = { bidCount: 0, open: [] as number[], lastPollAt: null as string | null, lastError: null as string | null };
  let timer: Timer | undefined;

  async function readsBackCorrectly(blobId: string, sha: string): Promise<boolean | null> {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await fetch(`${cfg.aggregatorUrl}/v1/blobs/${encodeURIComponent(blobId)}`, { signal: AbortSignal.timeout(15_000) });
        if (res.ok) return isFrameWithHash(new Uint8Array(await res.arrayBuffer()), sha);
      } catch {}
      await Bun.sleep(2000);
    }
    return null;
  }

  async function storeDrawing(id: number, sha: string, p: Pending): Promise<string | null> {
    const known = state.data.blobBySha[sha];
    if (known) {
      log(`bid #${id}: same drawing as before, reusing blob ${known}`);
      return known;
    }
    const bytes = await drawings.get(sha);
    if (!bytes) {
      if (!p.waitingLogged) log(`bid #${id}: waiting for the drawing with sha256 ${sha.slice(0, 12)}…`);
      p.waitingLogged = true;
      return null;
    }
    log(`bid #${id}: storing on Walrus (${storage.name})…`);
    const blobId = await storage.store(bytes, `bid-${id}`);
    const ok = await readsBackCorrectly(blobId, sha);
    if (ok === false) throw new Error(`blob ${blobId} read back with the wrong hash; not attaching`);
    log(`bid #${id}: stored as ${blobId}${ok ? ", read back and verified" : ", aggregator doesn't serve it yet"}`);
    state.data.blobBySha[sha] = blobId;
    await state.save();
    return blobId;
  }

  /** Resolves true once the bid has a blob attached on chain. */
  async function process(id: number, p: Pending): Promise<boolean> {
    const bid = await chain.bid(id);
    if (bid.blobId) return true;
    const blobId = await storeDrawing(id, bid.sha256Hash, p);
    if (!blobId) return false;
    log(`bid #${id}: attached in ${await chain.attach(id, blobId)}`);
    drawings.remove(bid.sha256Hash);
    ping({ type: "bid", bidId: id, stage: "stored", blobId });
    return true;
  }

  function attempt(id: number, p: Pending) {
    if (p.busy || Date.now() < p.nextTry) return;
    p.busy = true;
    process(id, p)
      .then((done) => done && pending.delete(id))
      .catch((e) => {
        p.failures++;
        const wait = Math.min(MAX_BACKOFF_MS, 2000 * 2 ** p.failures);
        p.nextTry = Date.now() + wait;
        log(`bid #${id}: ${e.shortMessage ?? e.message} (attempt ${p.failures}, retrying in ${wait / 1000} s)`);
      })
      .finally(() => {
        p.busy = false;
        if (pending.has(id) && Date.now() - p.since > GIVE_UP_MS) {
          log(`bid #${id}: giving up (${p.failures ? "storing kept failing" : "drawing never uploaded"})`);
          pending.delete(id);
        }
      });
  }

  async function poll() {
    const count = await chain.bidCount();
    for (let id = state.data.lastSeen + 1; id <= count; id++) {
      log(`bid #${id}: paid`);
      ping({ type: "bid", bidId: id, stage: "paid" });
      pending.set(id, newPending());
    }
    if (count > state.data.lastSeen) {
      state.data.lastSeen = count;
      await state.save();
    }
    for (const [id, p] of pending) attempt(id, p);
    Object.assign(status, { bidCount: count, open: [...pending.keys()], lastPollAt: new Date().toISOString(), lastError: null });
  }

  async function loop() {
    try {
      await poll();
    } catch (e) {
      status.lastError = (e as Error).message;
      log(`poll failed: ${status.lastError}`);
    }
    timer = setTimeout(loop, cfg.pollMs);
  }

  return {
    status,
    async start() {
      await state.load();
      // Recent bids seen before a restart that still have no blob.
      const count = await chain.bidCount();
      for (let id = Math.max(1, count - RECOVER_LAST_BIDS); id <= Math.min(count, state.data.lastSeen); id++) {
        if (!(await chain.bid(id)).blobId) pending.set(id, newPending());
      }
      loop();
    },
    stop: () => clearTimeout(timer),
  };
}

