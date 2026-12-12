import { useEffect, useState } from "react";
import { BidPanel } from "./components/BidPanel";
import { Editor } from "./components/Editor";
import { History } from "./components/History";
import { LiveScreen } from "./components/LiveScreen";
import { useBoard } from "./hooks";
import { blank } from "./lib/pixels";

function useRoute() {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const h = () => setHash(location.hash);
    window.addEventListener("hashchange", h);
    return () => window.removeEventListener("hashchange", h);
  }, []);
  return hash === "#/history" ? "history" : "home";
}

export default function App() {
  const route = useRoute();
  const { board, error, refresh } = useBoard();
  const [pixels, setPixels] = useState(blank);

  return (
    <div className="app">
      <header>
        <a href="#/" className="brand">Pixel Billboard</a>
        <nav>
          <a href="#/" aria-current={route === "home" ? "page" : undefined}>Screen</a>
          <a href="#/history" aria-current={route === "history" ? "page" : undefined}>History</a>
        </nav>
      </header>

      {route === "history" ? (
        <History />
      ) : (
        <main className="home">
          <div className="col">
            <p className="kicker">Live, on a real OLED somewhere</p>
            <LiveScreen board={board} error={error} />
          </div>
          <div className="col">
            <section className="panel">
              <h2>Your drawing</h2>
              <Editor pixels={pixels} onChange={setPixels} />
            </section>
            <BidPanel board={board} pixels={pixels} onBid={refresh} />
          </div>
        </main>
      )}
    </div>
  );
}
