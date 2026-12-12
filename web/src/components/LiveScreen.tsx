import { useDrawing } from "../hooks";
import type { Board } from "../lib/chain";
import { short, usdc } from "../lib/format";
import type { Verified } from "../lib/walrus";
import { Oled } from "./Oled";

type Tone = "idle" | "wait" | "bad" | "ok";

function describe(board: Board | null, error: string | null, verified: Verified | null): { message: string | null; tone: Tone } {
  const top = board?.top;
  if (!board) return error ? { message: "Can't reach the chain", tone: "bad" } : { message: "Connecting…", tone: "idle" };
  if (!top) return { message: "Bid to take this screen", tone: "idle" };
  if (!top.blobId) return { message: `Bid #${top.id} paid\nstoring on Walrus…`, tone: "wait" };
  if (!verified) return { message: "Fetching from Walrus…", tone: "wait" };
  if (verified.status === "tampered") return { message: "TAMPERED", tone: "bad" };
  if (verified.status === "unavailable") return { message: "Walrus unreachable\nretrying…", tone: "wait" };
  return { message: null, tone: "ok" };
}

/** What the real screen shows: chain → Walrus → sha256 check, the same steps the ESP takes. */
export function LiveScreen({ board, error }: { board: Board | null; error: string | null }) {
  const top = board?.top ?? null;
  const { verified, pixels } = useDrawing(top?.blobId || undefined, top?.sha256Hash);
  const { message, tone } = describe(board, error, verified);

  return (
    <section className="live" aria-label="Live screen">
      <div className="bezel">
        <Oled pixels={pixels} scale={4} />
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
              <dd className={tone === "ok" || tone === "bad" ? tone : ""}>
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
