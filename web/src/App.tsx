import { useEffect, useState } from "react";
import { About } from "./components/About";
import { BidPanel } from "./components/BidPanel";
import { Editor } from "./components/Editor";
import { History } from "./components/History";
import { LiveScreen } from "./components/LiveScreen";
import { Polaroid } from "./components/Polaroid";
import { Stickers } from "./components/Sprites";
import { config } from "./config";
import { useBoard } from "./hooks";
import type { Board } from "./lib/chain";
import { usdc } from "./lib/format";
import { blank } from "./lib/pixels";

type Route = "home" | "history" | "about";

function useRoute(): Route {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const h = () => {
      setHash(location.hash);
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", h);
    return () => window.removeEventListener("hashchange", h);
  }, []);
  return hash === "#/history" ? "history" : hash === "#/about" ? "about" : "home";
}

const LINKS: [Route, string, string][] = [
  ["home", "#/", "Screen"],
  ["history", "#/history", "History"],
  ["about", "#/about", "About"],
];

/** A live ticker: real numbers from the contract, not slogans. */
function Ticker({ board }: { board: Board | null }) {
  const items = [
    board?.top ? `Now showing bid #${board.top.id}` : "The screen is up for grabs",
    board ? `Next bid ${usdc(board.minBid)} USDC` : "Reading the chain…",
    `${board?.bidCount ?? "…"} drawings so far`,
    `Paid on ${config.chainName}`,
    "Stored on Walrus",
    "Checked by sha256",
  ];
  const run = items.map((t) => <span key={t}>{t}</span>);
  return (
    <div className="ticker" aria-hidden="true">
      <span className="ticker-live">Live</span>
      <div className="ticker-track">{run}{run}</div>
    </div>
  );
}

export default function App() {
  const route = useRoute();
  const { board, error, refresh } = useBoard();
  const [pixels, setPixels] = useState(blank);

  return (
    <>
      <Ticker board={board} />
      <div className="app">
          <header>
            <a href="#/" className="brand"><span className="brand-mark" aria-hidden="true" />Pixel Billboard</a>
            <nav>
              {LINKS.map(([r, href, label]) => (
                <a key={r} href={href} aria-current={route === r ? "page" : undefined}>{label}</a>
              ))}
            </nav>
            <a className="cta" href="#bid" onClick={() => route !== "home" && (location.hash = "#/")}>Bid now</a>
          </header>

          {route === "history" ? (
            <History />
          ) : route === "about" ? (
            <About />
          ) : (
            <main className="home">
              <section className="hero">
                <h1 className="display wobble" aria-label="Take the screen">
                  {"Take the screen".split(" ").map((word, w) => (
                    <span key={w} className="word">{[...word].map((ch, i) => <span key={i} aria-hidden="true">{ch}</span>)}</span>
                  ))}
                </h1>
                <p className="sub">Draw it. Bid a few cents. It's on a real screen in seconds.</p>
                <div className="stage">
                  <Stickers />
                  <Polaroid className="hero-photo" />
                  <LiveScreen board={board} error={error} />
                </div>
              </section>
              <div className="workbench" id="bid">
                <section className="card draw">
                  <h2>Your drawing</h2>
                  <Editor pixels={pixels} onChange={setPixels} />
                </section>
                <BidPanel board={board} pixels={pixels} onBid={refresh} />
              </div>
            </main>
          )}
      </div>
    </>
  );
}
