import { useEffect, useState } from "react";
import { useDrawing } from "../hooks";
import { readHistory, readReceipts, type BidInfo, type Receipts } from "../lib/chain";
import { blobUrl, explorer, short, usdc } from "../lib/format";
import { Ext } from "./Ext";
import { TimeAgo } from "./TimeAgo";
import { Oled } from "./Oled";

const STATUS_CLASS: Record<string, string> = { verified: "ok", TAMPERED: "bad" };

type ReceiptState = { state: "idle" | "loading" | "error" } | { state: "done"; receipts: Receipts };

function TxLink({ r, pick }: { r: ReceiptState; pick: (r: Receipts) => `0x${string}` | null }) {
  if (r.state === "error") return <>couldn't load</>;
  if (r.state !== "done") return <>looking up…</>;
  const tx = pick(r.receipts);
  return tx ? <Ext className="mono" href={explorer("tx", tx)}>{short(tx)}</Ext> : <>not found</>;
}

function Entry({ bid }: { bid: BidInfo }) {
  const [receipts, setReceipts] = useState<ReceiptState>({ state: "idle" });
  const loadReceipts = (open: boolean) => {
    if (!open || receipts.state === "loading" || receipts.state === "done") return;
    setReceipts({ state: "loading" });
    readReceipts(bid).then(
      (r) => setReceipts({ state: "done", receipts: r }),
      () => setReceipts({ state: "error" }),
    );
  };
  const { verified, pixels } = useDrawing(bid.blobId || undefined, bid.sha256Hash);
  const status = !bid.blobId
    ? "never stored"
    : !verified
      ? "checking…"
      : { ok: "verified", tampered: "TAMPERED", unavailable: "unavailable" }[verified.status];

  return (
    <li className="entry" data-testid="history-entry">
      <div className={status === "checking…" ? "thumb loading" : "thumb"}>
        <Oled pixels={pixels} scale={3} dots={false} />
        {status !== "verified" && <span className="thumb-msg">{status}</span>}
      </div>
      <div className="entry-head">
        <strong>#{bid.id}</strong>
        <span>{usdc(bid.amount)} USDC</span>
        <TimeAgo className="when" at={bid.at} />
        <span className={`badge ${STATUS_CLASS[status] ?? ""}`}>{status === "verified" ? "✓ verified" : status}</span>
      </div>
      <details className="verify" onToggle={(e) => loadReceipts(e.currentTarget.open)}>
        <summary>Receipts</summary>
      <dl className="proof">
        <div><dt>When</dt><dd>{new Date(bid.at * 1000).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "medium" })}</dd></div>
        <div><dt>Bidder</dt><dd><Ext className="mono" href={explorer("address", bid.bidder)}>{short(bid.bidder)}</Ext></dd></div>
        <div><dt>Payment</dt><dd><TxLink r={receipts} pick={(r) => r.bidTx} /></dd></div>
        <div><dt>Paid hash</dt><dd className="mono" title={bid.sha256Hash}>{short(bid.sha256Hash)}</dd></div>
        <div><dt>Walrus blob</dt><dd>{bid.blobId ? <Ext className="mono" href={blobUrl(bid.blobId)}>{bid.blobId.slice(0, 10)}…</Ext> : "not stored"}</dd></div>
        <div><dt>Blob attached</dt><dd>{bid.blobId ? <TxLink r={receipts} pick={(r) => r.attachTx} /> : "—"}</dd></div>
      </dl>
      {bid.blobId && (
        <>
          <p>Check it yourself: the blob's sha256 should equal the hash paid for on chain.</p>
          <code>curl -s {blobUrl(bid.blobId)} | sha256sum</code>
          <code>{bid.sha256Hash.slice(2)}</code>
        </>
      )}
      </details>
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
    <main className="page history">
      <h1 className="display">Hall of fame</h1>
      <p className="lede">Everything that's been on the screen, read from the contract and fetched from Walrus. Each drawing is checked against the sha256 its bidder paid for.</p>
      {error && <p className="bad">{error}</p>}
      {!bids && !error && <p className="lede">Loading…</p>}
      {bids?.length === 0 && <p className="lede">No bids yet.</p>}
      <ul className="entries">
        {bids?.map((bid) => <Entry key={bid.id} bid={bid} />)}
      </ul>
    </main>
  );
}
