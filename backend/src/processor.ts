import { mkdirSync } from "node:fs";
import { join } from "node:path";
import type { Chain } from "./chain";
import type { Config } from "./config";
import type { DrawingStore } from "./drawings";
import { isFrameWithHash } from "./frame";
import type { Storage } from "./storage";

// Every Walrus upload attempt is paid for up front, even when it then fails, and can't be resumed. So waiting is
// free (for the drawing, for Walrus to accept writes, for the daily cap), but a bid only gets a few paid tries.
const DRAWING_WAIT_MS = 2 * 3600_000;
const MAX_UPLOADS_PER_BID = 3;
const MAX_BACKOFF_MS = 60_000;
const DAY_MS = 24 * 3600_000;

type Pending = { since: number; sha?: string; failures: number; nextTry: number; busy: boolean; waitingLogged: boolean };
export type ScreenMessage = { type: "bid"; bidId: number; stage: "paid" } | { type: "bid"; bidId: number; stage: "stored"; blobId: string };

const log = (msg: string) => console.log(`[processor] ${msg}`);
class GiveUp extends Error {}
const newPending = (): Pending => ({ since: Date.now(), failures: 0, nextTry: 0, busy: false, waitingLogged: false });

function createState(dataDir: string) {
  mkdirSync(dataDir, { recursive: true });
  const file = Bun.file(join(dataDir, "state.json"));
  const data = { lastSeen: 0, open: [] as number[], blobBySha: {} as Record<string, string>, storedAt: [] as number[], uploads: {} as Record<number, number> };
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
    const tries = state.data.uploads[id] ?? 0;
    if (tries >= MAX_UPLOADS_PER_BID) throw new GiveUp(`${tries} paid uploads failed`);
    // Walrus mainnet costs real WAL/SUI per upload while bids are free testnet USDC, so cap the spend.
    state.data.storedAt = state.data.storedAt.filter((t) => t > Date.now() - DAY_MS);
    if (state.data.storedAt.length >= cfg.maxStoresPerDay) {
      throw new Error(`daily cap of ${cfg.maxStoresPerDay} Walrus uploads reached, waiting`);
    }
    const reason = await storage.notReady?.();
    if (reason) throw new Error(`${reason}, waiting`);

    // Count the attempt before paying, so a crash mid-upload can't lead to unlimited retries.
    state.data.uploads[id] = tries + 1;
    state.data.storedAt.push(Date.now());
    await state.save();
    log(`bid #${id}: storing on Walrus (${storage.name}), paid try ${tries + 1} of ${MAX_UPLOADS_PER_BID}…`);
    const blobId = await storage.store(bytes, `bid-${id}`);
    const ok = await readsBackCorrectly(blobId, sha);
    if (ok === false) throw new GiveUp(`blob ${blobId} read back with the wrong hash`);
    log(`bid #${id}: stored as ${blobId}${ok ? ", read back and verified" : ", aggregator doesn't serve it yet"}`);
    state.data.blobBySha[sha] = blobId;
    await state.save();
    return blobId;
  }

  /** Resolves true once the bid has a blob attached on chain. */
  async function process(id: number, p: Pending): Promise<boolean> {
    const bid = await chain.bid(id);
    p.sha = bid.sha256Hash;
    if (bid.blobId) return true;
    const blobId = await storeDrawing(id, bid.sha256Hash, p);
    if (!blobId) return false;
    log(`bid #${id}: attached in ${await chain.attach(id, blobId)}`);
    drawings.remove(bid.sha256Hash);
    ping({ type: "bid", bidId: id, stage: "stored", blobId });
    return true;
  }

  async function close(id: number) {
    pending.delete(id);
    delete state.data.uploads[id];
    state.data.open = [...pending.keys()];
    await state.save();
  }

  function attempt(id: number, p: Pending) {
    if (p.busy || Date.now() < p.nextTry) return;
    p.busy = true;
    process(id, p)
      .then((done) => {
        if (done) return close(id);
        if (Date.now() - p.since > DRAWING_WAIT_MS) {
          log(`bid #${id}: giving up, the drawing was never uploaded`);
          return close(id);
        }
      })
      .catch((e) => {
        if (e instanceof GiveUp) {
          log(`bid #${id}: giving up, ${e.message}; not paying for another try`);
          return close(id);
        }
        p.failures++;
        const wait = Math.min(MAX_BACKOFF_MS, 2000 * 2 ** p.failures);
        p.nextTry = Date.now() + wait;
        log(`bid #${id}: ${e.shortMessage ?? e.message} (attempt ${p.failures}, retrying in ${wait / 1000} s)`);
      })
      .finally(() => {
        p.busy = false;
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
      state.data.open = [...pending.keys()];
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
    /** Drawings that paid bids still need, so the cleanup keeps them. */
    neededShas: () => new Set([...pending.values()].flatMap((p) => (p.sha ? [p.sha] : []))),
    async start() {
      await state.load();
      for (const id of state.data.open) pending.set(id, newPending());
      loop();
    },
    stop: () => clearTimeout(timer),
  };
}

