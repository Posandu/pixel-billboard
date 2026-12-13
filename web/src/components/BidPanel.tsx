import { useState, type ReactNode } from "react";
import { parseUnits } from "viem";
import { useCountdown, useWallet } from "../hooks";
import { uploadDrawing } from "../lib/backend";
import type { Board } from "../lib/chain";
import { short, usdc } from "../lib/format";
import { encode, isEmpty, sha256Hex, type Pixels } from "../lib/pixels";
import { explain, placeBid, type Step } from "../lib/wallet";
import { Confetti } from "./Sprites";

const STEP_TEXT: Record<Step, string> = {
  upload: "Sending drawing to the backend…",
  approve: "Approve USDC in your wallet…",
  bid: "Confirm the bid in your wallet…",
  confirm: "Waiting for the block…",
};

function parseAmount(text: string): bigint | null {
  try {
    return text ? parseUnits(text, 6) : null;
  } catch {
    return null;
  }
}

export function BidPanel({ board, pixels, onBid }: { board: Board | null; pixels: Pixels; onBid: () => void }) {
  const wallet = useWallet(board?.bidCount);
  const [typed, setTyped] = useState<string | null>(null);
  const [step, setStep] = useState<Step | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const min = board?.minBid ?? 0n;
  const lockLeft = useCountdown(board?.lockedUntil ?? 0, board?.chainNow ?? 0);
  const amountText = typed ?? (min > 0n ? usdc(min) : "");
  const amount = parseAmount(amountText);

  const empty = isEmpty(pixels);
  const tooLow = amount !== null && amount < min;
  const tooPoor = amount !== null && wallet.balance !== null && amount > wallet.balance;
  const canBid = !!wallet.account && !step && !empty && amount !== null && !tooLow && !tooPoor && lockLeft === 0;

  async function submit() {
    if (!wallet.account || amount === null) return;
    setError(null);
    setDone(null);
    try {
      const bytes = encode(pixels);
      setStep("upload");
      const uploaded = await uploadDrawing(bytes);
      await placeBid(wallet.account, amount, await sha256Hex(bytes), setStep);
      setDone(uploaded ? "You're on the screen. Storing your drawing on Walrus…" : "Bid placed, but no backend is configured, so the drawing won't be stored.");
      setTyped(null);
      onBid();
    } catch (e) {
      setError(explain(e));
    } finally {
      setStep(null);
    }
  }

  let status: ReactNode = <span>USDC goes to the screen's owner. No refunds when you're outbid.</span>;
  if (error ?? wallet.error) status = <span className="bad">{error ?? wallet.error}</span>;
  else if (!wallet.account) status = <span>Connect a wallet to bid</span>;
  else if (empty) status = <span>Draw something first</span>;
  else if (tooLow) status = <span className="bad">At least {usdc(min)} USDC</span>;
  else if (tooPoor) status = <span className="bad">Not enough USDC in this wallet</span>;
  else if (done) status = <span className="ok">{done}</span>;

  return (
    <section className="card bid" aria-label="Bid">
      <div className="row between">
        <h2>Place a bid</h2>
        {wallet.account ? (
          <span className="pill mono" data-testid="account">
            {short(wallet.account)}
            {wallet.balance !== null && ` · ${usdc(wallet.balance)} USDC`}
          </span>
        ) : (
          <button className="primary" onClick={wallet.connect}>Connect wallet</button>
        )}
      </div>

      <p className="facts">
        Beat <strong data-testid="min-bid">{board ? `${usdc(min)} USDC` : "…"}</strong> to take it
        {lockLeft > 0 && <span className="lock"> · locked {lockLeft}s</span>}
      </p>

      <label className="amount">
        <span>Your bid</span>
        <div className="input">
          <input
            inputMode="decimal"
            value={amountText}
            onChange={(e) => {
              setTyped(e.target.value);
              setError(null);
              setDone(null);
            }}
            aria-invalid={tooLow || tooPoor}
            data-testid="amount"
          />
          <span>USDC</span>
        </div>
      </label>

      <button className="primary big" disabled={!canBid} onClick={submit} data-testid="bid-button">
        {step ? STEP_TEXT[step] : lockLeft > 0 ? `Locked for ${lockLeft}s` : "Bid and show it"}
      </button>

      {done && <Confetti key={done} />}
      <p className="hint" role="status" data-testid="bid-status">
        {/* remount only the text, so a new message fades in while the live region stays put */}
        <span key={String(error ?? wallet.error ?? (!wallet.account ? "connect" : empty ? "empty" : tooLow ? "low" : tooPoor ? "poor" : done ?? "ok"))}>{status}</span>
      </p>
    </section>
  );
}
