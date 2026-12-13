import { useEffect, useRef, useState } from "react";
import { H, W, type Pixels } from "../lib/pixels";

const LIT = "#cfe8ff";
const OFF = "#0b0f14";

/** Device pixels per OLED pixel: as big as `scale` allows, but never so wide the browser has to shrink the
 *  canvas (shrinking the dot grid makes stripes). `chrome` is the horizontal space taken by everything around it. */
function useDotSize(scale: number, chrome: number) {
  const pick = () => {
    const dpr = window.devicePixelRatio || 1;
    const vw = document.documentElement.clientWidth;
    // `chrome` is measured on a phone; wider layouts have more padding around the screen
    const fits = Math.floor(((vw - chrome - (vw >= 640 ? 30 : 0)) * dpr) / W);
    return { dpr, dev: Math.max(1, Math.min(Math.round(scale * dpr), fits)) };
  };
  const [size, setSize] = useState(pick);
  useEffect(() => {
    const on = () => setSize(pick());
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scale, chrome]);
  return size;
}

/** Renders pixels like the SSD1306: square dots with a hairline gap when they're big enough to show one. */
export function Oled({ pixels, scale = 4, chrome = 95, dots = true, className }: { pixels: Pixels | null; scale?: number; chrome?: number; dots?: boolean; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { dpr, dev } = useDotSize(scale, chrome);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    c.width = W * dev;
    c.height = H * dev;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, c.width, c.height);
    const gap = dots && dev >= 4 ? Math.max(1, Math.round(dpr * 0.75)) : 0;
    const dot = dev - gap;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const lit = pixels ? pixels[y * W + x] : 0;
        if (!lit && gap === 0) continue;
        ctx.fillStyle = lit ? LIT : OFF;
        ctx.fillRect(x * dev, y * dev, dot, dot);
      }
    }
  }, [pixels, dev, dpr, dots]);

  return <canvas ref={ref} className={className} style={{ width: (W * dev) / dpr, height: (H * dev) / dpr }} />;
}
