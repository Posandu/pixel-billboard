import { useMemo } from "react";
import { useVerified } from "../hooks";
import { short, usdc, type Board } from "../lib/chain";
import { decode } from "../lib/pixels";
import { Oled } from "./Oled";

/** What the real screen shows, worked out the same way the ESP does: chain → Walrus → sha256 check. */
export function LiveScreen({ board, error }: { board: Board | null; error: string | null }) {
  const top = board?.top ?? null;
  const v = useVerified(top?.blobId || undefined, top?.sha256Hash);
  const pixels = useMemo(() => (v?.status === "ok" ? decode(v.bytes) : null), [v]);

  let message: string | null = null;
  let tone: "idle" | "wait" | "bad" | "ok" = "idle";
  if (error && !board) { message = "Can't reach the chain"; tone = "bad"; }
  else if (!board) message = "Connecting…";
  else if (!top) message = "Bid to take this screen";
  else if (!top.blobId) { message = `Bid #${top.id} paid\nstoring on Walrus…`; tone = "wait"; }
  else if (!v) { message = "Fetching from Walrus…"; tone = "wait"; }
  else if (v.status === "tampered") { message = "TAMPERED"; tone = "bad"; }
  else if (v.status === "unavailable") { message = "Walrus unreachable\nretrying…"; tone = "wait"; }
  else tone = "ok";

  return (
    <section className="live" aria-label="Live screen">
      <div className="bezel">
        <Oled pixels={pixels} scale={4} className="live-oled" />
        {message && <div className={`oled-msg ${tone}`} data-testid="screen-message">{message}</div>}
      </div>
      <dl className="meta" data-testid="screen-meta">
        {top ? (
          <>
            <div><dt>Bid</dt><dd>#{top.id}</dd></div>
            <div><dt>Paid</dt><dd>{usdc(top.amount)} USDC</dd></div>
            <div><dt>By</dt><dd className="mono">{short(top.bidder)}</dd></div>
            <div>
              <dt>Check</dt>
              <dd className={tone === "ok" ? "ok" : tone === "bad" ? "bad" : ""}>
                {tone === "ok" ? "sha256 matches" : tone === "bad" ? "sha256 mismatch" : "pending"}
              </dd>
            </div>
          </>
        ) : (
          <div><dt>Status</dt><dd>{board ? "No bids yet" : "…"}</dd></div>
        )}
      </dl>
    </section>
  );
}
