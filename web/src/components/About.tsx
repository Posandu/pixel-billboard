import { useEffect, useState } from "react";
import { config } from "../config";
import { publicClient } from "../lib/chain";
import { billboardAbi } from "../lib/abi";
import { explorer, usdc } from "../lib/format";
import { Ext } from "./Ext";
import { Polaroid } from "./Polaroid";

function usePrices() {
  const [p, setP] = useState<{ base: bigint; step: bigint; owner: string } | null>(null);
  useEffect(() => {
    const c = { address: config.contract, abi: billboardAbi } as const;
    Promise.all([
      publicClient.readContract({ ...c, functionName: "BASE_BID" }),
      publicClient.readContract({ ...c, functionName: "STEP" }),
      publicClient.readContract({ ...c, functionName: "owner" }),
    ])
      .then(([base, step, owner]) => setP({ base, step, owner }))
      .catch(() => setP(null));
  }, []);
  return p;
}

export function About() {
  const p = usePrices();
  const host = (u: string) => u.replace(/^https?:\/\//, "");
  return (
    <main className="page about">
      <h1 className="display">How it works</h1>
      <p className="lede">
        A real 128×64 OLED that anyone can take over. Draw on this site and bid USDC on Arc. The drawing is stored on Walrus, its blob ID is
        written next to your bid on chain, and the screen fetches it, checks the sha256 you paid for, and shows it until someone outbids you.
      </p>

      <section className="real">
        <Polaroid caption="On my desk, showing bid #3" />
        <div>
          <h2>The real thing</h2>
          <p>
            A 0.96 inch SSD1306 OLED on an ESP8266 board. It reads the contract every 5 seconds, fetches the drawing from a Walrus
            aggregator and only draws it if the sha256 matches the one paid for.
          </p>
          <p className="dim">
            Some pixels on the right gave up right after testing. The board just squeezes each drawing into the part that still works, so the
            show goes on, a little to the left.
          </p>
        </div>
      </section>

      <section className="card tone-blue">
        <h2>On chain</h2>
        <dl className="kv">
          <div><dt>Network</dt><dd>{config.chainName} (chain {config.chainId})</dd></div>
          <div><dt>Contract</dt><dd><Ext className="mono" href={explorer("address", config.contract)}>{config.contract}</Ext></dd></div>
          <div><dt>USDC</dt><dd><Ext className="mono" href={explorer("address", config.usdc)}>{config.usdc}</Ext></dd></div>
          <div><dt>Owner</dt><dd>{p ? <Ext className="mono" href={explorer("address", p.owner)}>{p.owner}</Ext> : "…"}</dd></div>
          <div><dt>Prices</dt><dd>{p ? `${usdc(p.base)} USDC to start, +${usdc(p.step)} to outbid` : "…"}</dd></div>
          <div><dt>Rules</dt><dd>No bids within 6 s of the last one. After 10 minutes with no bids the price drops back to the start.</dd></div>
        </dl>
      </section>

      <section className="card tone-green">
        <h2>Storage</h2>
        <dl className="kv">
          <div><dt>Where</dt><dd>Walrus mainnet, published through Morse</dd></div>
          <div><dt>Read from</dt><dd><Ext className="mono" href={config.aggregator}>{host(config.aggregator)}</Ext></dd></div>
          <div><dt>Backend</dt><dd>{config.backend ? <Ext className="mono" href={`${config.backend}/api/status`}>{host(config.backend)}</Ext> : "none"}</dd></div>
        </dl>
      </section>

      <section className="card tone-yellow">
        <h2>How a bid becomes pixels</h2>
        <ol className="steps">
          <li><strong>You bid.</strong> The contract takes your USDC and records the sha256 of your 1 KB drawing.</li>
          <li><strong>The backend stores it.</strong> It uploads the exact bytes to Walrus and writes the blob ID next to your bid. It can't change your drawing: the hash is already on chain.</li>
          <li><strong>The screen checks it.</strong> An ESP8266 reads the contract, fetches the blob from a Walrus aggregator, and only draws it if the sha256 matches.</li>
        </ol>
        <p className="dim">Every bid can be checked the same way from the <a href="#/history">History</a> page.</p>
      </section>
    </main>
  );
}
