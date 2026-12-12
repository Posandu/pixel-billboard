import { useEffect, useState } from "react";
import { parseUnits, type Address } from "viem";
import { config } from "../config";
import { useCountdown } from "../hooks";
import { uploadDrawing } from "../lib/backend";
import { short, usdc, type Board } from "../lib/chain";
import { encode, isEmpty, sha256Hex, type Pixels } from "../lib/pixels";
import { connect, connectedAccount, explain, placeBid, usdcBalance, type Step } from "../lib/wallet";

const STEP_TEXT: Record<Step, string> = {
  upload: "Sending drawing to the backend…",
  approve: "Approve USDC in your wallet…",
  bid: "Confirm the bid in your wallet…",
  confirm: "Waiting for the block…",
};

export function BidPanel({ board, pixels, onBid }: { board: Board | null; pixels: Pixels; onBid: () => void }) {
  const [account, setAccount] = useState<Address | null>(null);
  const [balance, setBalance] = useState<bigint | null>(null);
  const [typed, setTyped] = useState<string | null>(null); // null = follow the minimum
  const [step, setStep] = useState<Step | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const min = board?.minBid ?? 0n;
  const lockLeft = useCountdown(board?.lockedUntil ?? 0, board?.chainNow ?? 0);

  useEffect(() => { connectedAccount().then(setAccount).catch(() => {}); }, []);
  useEffect(() => {
    const eth = window.ethereum;
    if (!eth?.on) return;
    const h = (a: Address[]) => setAccount(a[0] ?? null);
    eth.on("accountsChanged", h);
    return () => eth.removeListener?.("accountsChanged", h);
  }, []);
  useEffect(() => {
    if (!account) return;
    usdcBalance(account).then(setBalance).catch(() => setBalance(null));
  }, [account, board?.bidCount]);
  const amount = typed ?? (min > 0n ? usdc(min) : "");

  let parsed: bigint | null = null;
  try { parsed = amount ? parseUnits(amount, 6) : null; } catch { parsed = null; }

  const busy = step !== null;
  const empty = isEmpty(pixels);
  const tooLow = parsed !== null && parsed < min;
  const tooPoor = parsed !== null && balance !== null && parsed > balance;
  const canBid = !!account && !busy && !empty && parsed !== null && !tooLow && !tooPoor && lockLeft === 0;

  async function onConnect() {
    setError(null);
    try { setAccount(await connect()); } catch (e) { setError(explain(e)); }
  }

  async function onSubmit() {
    if (!account || parsed === null) return;
    setError(null);
    setDone(null);
    try {
      const bytes = encode(pixels);
      const sha = await sha256Hex(bytes);
      setStep("upload");
      const sent = await uploadDrawing(bytes);
      await placeBid(account, parsed, sha, setStep);
      setDone(sent ? "You're on the screen. Storing your drawing on Walrus…" : "Bid placed. (No backend configured, so the drawing won't be stored.)");
      setTyped(null);
      onBid();
    } catch (e) {
      setError(explain(e));
    } finally {
      setStep(null);
    }
  }

  return (
    <section className="panel bid" aria-label="Bid">
      <div className="row between">
        <h2>Take the screen</h2>
        {account ? (
          <span className="pill mono" data-testid="account">{short(account)}{balance !== null && ` · ${usdc(balance)} USDC`}</span>
        ) : (
          <button className="primary" onClick={onConnect}>Connect wallet</button>
        )}
      </div>

      <div className="facts">
        <div><span>Minimum</span><strong data-testid="min-bid">{board ? `${usdc(min)} USDC` : "…"}</strong></div>
        <div><span>Lock</span><strong>{lockLeft > 0 ? `${lockLeft}s` : "open"}</strong></div>
        <div><span>Network</span><strong>{config.chainName}</strong></div>
      </div>

      <label className="amount">
        <span>Your bid</span>
        <div className="input">
          <input
            inputMode="decimal"
            value={amount}
            onChange={(e) => { setTyped(e.target.value); setError(null); setDone(null); }}
            aria-invalid={tooLow || tooPoor}
            data-testid="amount"
          />
          <span>USDC</span>
        </div>
      </label>

      <button className="primary big" disabled={!canBid} onClick={onSubmit} data-testid="bid-button">
        {busy ? STEP_TEXT[step!] : lockLeft > 0 ? `Locked for ${lockLeft}s` : "Bid and show it"}
      </button>

      <p className="hint" role="status" data-testid="bid-status">
        {error ? <span className="bad">{error}</span>
          : !account ? "Connect a wallet to bid."
          : empty ? "Draw something first."
          : tooLow ? <span className="bad">At least {usdc(min)} USDC.</span>
          : tooPoor ? <span className="bad">Not enough USDC in this wallet.</span>
          : done ? <span className="ok">{done}</span>
          : "USDC goes to the screen's owner. No refunds when you're outbid."}
      </p>
    </section>
  );
}
