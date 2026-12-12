import { useEffect, useState } from "react";
import { useDrawing } from "../hooks";
import { readHistory, type BidInfo } from "../lib/chain";
import { short, usdc } from "../lib/format";
import { Oled } from "./Oled";

const STATUS_CLASS: Record<string, string> = { verified: "ok", TAMPERED: "bad" };

function Entry({ bid }: { bid: BidInfo }) {
  const { verified, pixels } = useDrawing(bid.blobId || undefined, bid.sha256Hash);
  const status = !bid.blobId
    ? "never stored"
    : !verified
      ? "checking…"
      : { ok: "verified", tampered: "TAMPERED", unavailable: "unavailable" }[verified.status];

  return (
    <li className="entry" data-testid="history-entry">
      <div className="thumb">
        <Oled pixels={pixels} scale={2} />
        {status !== "verified" && <span className="thumb-msg">{status}</span>}
      </div>
      <div className="entry-meta">
        <strong>#{bid.id}</strong>
        <span>{usdc(bid.amount)} USDC</span>
        <span className="mono">{short(bid.bidder)}</span>
        <span>{new Date(bid.at * 1000).toLocaleString()}</span>
        <span className={STATUS_CLASS[status] ?? "dim"}>{status}</span>
      </div>
    </li>
  );
}

export function History() {
  const [bids, setBids] = useState<BidInfo[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    readHistory().then(setBids).catch((e) => setError((e as Error).message));
  }, []);

  return (
    <section className="history">
      <h2>Everything that's been on the screen</h2>
      <p className="hint">Read from the contract's events and Walrus. Each drawing is checked against the sha256 its bidder paid for.</p>
      {error && <p className="bad">{error}</p>}
      {!bids && !error && <p className="hint">Loading…</p>}
      {bids?.length === 0 && <p className="hint">No bids yet.</p>}
      <ul className="entries">
        {bids?.map((bid) => <Entry key={bid.id} bid={bid} />)}
      </ul>
    </section>
  );
}
