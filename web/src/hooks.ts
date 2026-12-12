import { useCallback, useEffect, useRef, useState } from "react";
import type { Hex } from "viem";
import { fetchVerified, readBoard, type Board, type Verified } from "./lib/chain";

/** Polls the contract. `refresh()` re-reads straight away (after a bid). */
export function useBoard(intervalMs = 2000) {
  const [board, setBoard] = useState<Board | null>(null);
  const [error, setError] = useState<string | null>(null);
  const alive = useRef(true);

  const refresh = useCallback(async () => {
    try {
      const b = await readBoard();
      if (alive.current) { setBoard(b); setError(null); }
    } catch (e) {
      if (alive.current) setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    refresh();
    const t = setInterval(refresh, intervalMs);
    return () => { alive.current = false; clearInterval(t); };
  }, [refresh, intervalMs]);

  return { board, error, refresh };
}

/** Fetch + verify a blob once it's attached. */
export function useVerified(blobId: string | undefined, sha: Hex | undefined) {
  const key = blobId && sha ? `${blobId}:${sha}` : null;
  const [v, setV] = useState<{ key: string; result: Verified } | null>(null);
  useEffect(() => {
    if (!blobId || !sha) return;
    let on = true;
    fetchVerified(blobId, sha).then((result) => on && setV({ key: `${blobId}:${sha}`, result }));
    return () => { on = false; };
  }, [blobId, sha]);
  return v && v.key === key ? v.result : null; // a stale result for another blob never shows
}

/** Seconds left until a chain timestamp, ticking locally. */
export function useCountdown(until: number, chainNow: number) {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    const start = Date.now();
    const base = until - chainNow;
    const tick = () => setLeft(Math.max(0, Math.ceil(base - (Date.now() - start) / 1000)));
    tick();
    const t = setInterval(tick, 250);
    return () => clearInterval(t);
  }, [until, chainNow]);
  return left;
}
