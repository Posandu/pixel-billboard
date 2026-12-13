import { useDrawing } from "../hooks";
import type { Board } from "../lib/chain";
import { explorer, short, usdc } from "../lib/format";
import { Ext } from "./Ext";
import { TimeAgo } from "./TimeAgo";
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
        {/* keyed by bid, so a new drawing gets the power-on fade and nothing else re-animates */}
        <div className="screen-frame" key={pixels ? `bid-${top?.id}` : "empty"}>
          <Oled pixels={pixels} scale={5} chrome={88} />
        </div>
        {message && <div key={message} className={`oled-msg ${tone}`} data-testid="screen-message">{message}</div>}
      </div>
      <p className="meta" data-testid="screen-meta">
        {top ? (
          <>
            <span>#{top.id}</span>
            <span>{usdc(top.amount)} USDC</span>
            <TimeAgo className="dim" at={top.at} />
            <Ext className="mono" href={explorer("address", top.bidder)}>{short(top.bidder)}</Ext>
            <span className={`check ${tone === "ok" || tone === "bad" ? tone : ""}`}>
              {tone === "ok" ? "✓ verified" : tone === "bad" ? "✗ tampered" : "checking…"}
            </span>
          </>
        ) : (
          <span>{board ? "Nobody's on yet, be the first" : "…"}</span>
        )}
      </p>
    </section>
  );
}
