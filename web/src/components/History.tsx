import { useEffect, useMemo, useState } from "react";
import { useVerified } from "../hooks";
import { readHistory, short, usdc, type BidInfo } from "../lib/chain";
import { decode } from "../lib/pixels";
import { Oled } from "./Oled";

function Entry({ b }: { b: BidInfo }) {
  const v = useVerified(b.blobId || undefined, b.sha256Hash);
  const pixels = useMemo(() => (v?.status === "ok" ? decode(v.bytes) : null), [v]);
  const status = !b.blobId ? "never stored" : !v ? "checking…" : v.status === "ok" ? "verified" : v.status === "tampered" ? "TAMPERED" : "unavailable";
  return (
    <li className="entry" data-testid="history-entry">
      <div className="thumb">
        <Oled pixels={pixels} scale={2} />
        {status !== "verified" && <span className="thumb-msg">{status}</span>}
      </div>
      <div className="entry-meta">
        <strong>#{b.id}</strong>
        <span>{usdc(b.amount)} USDC</span>
        <span className="mono">{short(b.bidder)}</span>
        <span>{new Date(b.at * 1000).toLocaleString()}</span>
        <span className={status === "verified" ? "ok" : status === "TAMPERED" ? "bad" : "dim"}>{status}</span>
      </div>
    </li>
  );
}

export function History() {
  const [items, setItems] = useState<BidInfo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    readHistory().then(setItems).catch((e) => setError((e as Error).message));
  }, []);

  return (
    <section className="history">
      <h2>Everything that's been on the screen</h2>
      <p className="hint">Read straight from the contract's events and Walrus. Each drawing is checked against the sha256 its bidder paid for.</p>
      {error && <p className="bad">{error}</p>}
      {!items && !error && <p className="hint">Loading…</p>}
      {items?.length === 0 && <p className="hint">No bids yet.</p>}
      <ul className="entries">{items?.map((b) => <Entry key={b.id} b={b} />)}</ul>
    </section>
  );
}
