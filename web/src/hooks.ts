import { useCallback, useEffect, useMemo, useState } from "react";
import type { Address, Hex } from "viem";
import { config } from "./config";
import { readBoard, type Board } from "./lib/chain";
import { decode } from "./lib/pixels";
import { connect, connectedAccount, explain, usdcBalance } from "./lib/wallet";
import { fetchVerified, type Verified } from "./lib/walrus";

/** The board, kept fresh without hammering the RPC: the backend's websocket says when something happened,
 *  a slow poll covers the gaps, and nothing runs while the tab is hidden. */
export function useBoard(intervalMs = 15_000) {
  const [board, setBoard] = useState<Board | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setBoard(await readBoard());
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined;
    const start = () => {
      clearInterval(timer);
      if (document.hidden) return;
      refresh();
      timer = setInterval(refresh, intervalMs);
    };
    document.addEventListener("visibilitychange", start);
    start();

    // push: the backend pings when a bid is paid and when its drawing is stored
    let ws: WebSocket | undefined;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let closed = false;
    const open = () => {
      if (!config.backend || closed) return;
      ws = new WebSocket(`${config.backend.replace(/^http/, "ws")}/screen`);
      ws.onmessage = (e) => {
        if (!document.hidden && String(e.data).includes('"bid"')) refresh();
      };
      ws.onclose = () => {
        if (!closed) retry = setTimeout(open, 10_000);
      };
    };
    open();

    return () => {
      closed = true;
      clearInterval(timer);
      clearTimeout(retry);
      ws?.close();
      document.removeEventListener("visibilitychange", start);
    };
  }, [refresh, intervalMs]);

  return { board, error, refresh };
}

/** The verified drawing for a bid; `verified` is null while it's loading or when there's no blob. */
export function useDrawing(blobId: string | undefined, sha: Hex | undefined) {
  const key = blobId && sha ? `${blobId}:${sha}` : null;
  const [result, setResult] = useState<{ key: string; verified: Verified } | null>(null);

  useEffect(() => {
    if (!blobId || !sha) return;
    let current = true;
    fetchVerified(blobId, sha).then((verified) => current && setResult({ key: `${blobId}:${sha}`, verified }));
    return () => {
      current = false;
    };
  }, [blobId, sha]);

  const verified = result?.key === key ? result.verified : null;
  const pixels = useMemo(() => (verified?.status === "ok" ? decode(verified.bytes) : null), [verified]);
  return { verified, pixels };
}

/** Seconds until a chain timestamp, counted down locally from the chain's own clock. */
export function useCountdown(until: number, chainNow: number) {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    const start = Date.now();
    const tick = () => setLeft(Math.max(0, Math.ceil(until - chainNow - (Date.now() - start) / 1000)));
    tick();
    const timer = setInterval(tick, 250);
    return () => clearInterval(timer);
  }, [until, chainNow]);
  return left;
}

export function useWallet(refreshKey: unknown) {
  const [account, setAccount] = useState<Address | null>(null);
  const [balance, setBalance] = useState<bigint | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    connectedAccount().then(setAccount).catch(() => {});
    const eth = window.ethereum;
    const onChange = (accounts: Address[]) => setAccount(accounts[0] ?? null);
    eth?.on?.("accountsChanged", onChange);
    return () => eth?.removeListener?.("accountsChanged", onChange);
  }, []);

  useEffect(() => {
    if (account) usdcBalance(account).then(setBalance).catch(() => setBalance(null));
  }, [account, refreshKey]);

  const connectWallet = async () => {
    setError(null);
    try {
      setAccount(await connect());
    } catch (e) {
      setError(explain(e));
    }
  };

  return { account, balance, error, connect: connectWallet };
}
