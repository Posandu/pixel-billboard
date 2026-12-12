import { useEffect, useRef } from "react";
import { H, W, type Pixels } from "../lib/pixels";

const LIT = "#cfe8ff";
const OFF = "#0b0f14";

/** Draws 128x64 pixels like the real SSD1306: square dots with a hairline gap when big enough. */
export function Oled({ pixels, scale = 4, className }: { pixels: Pixels | null; scale?: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = W * scale * dpr;
    c.height = H * scale * dpr;
    const ctx = c.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, W * scale, H * scale);
    const gap = scale >= 4 ? 1 : 0; // whole pixels, so dots stay crisp
    const dot = scale - gap;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const lit = pixels ? pixels[y * W + x] : 0;
        if (!lit && gap === 0) continue;
        ctx.fillStyle = lit ? LIT : OFF;
        ctx.fillRect(x * scale, y * scale, dot, dot);
      }
    }
  }, [pixels, scale]);

  return <canvas ref={ref} className={className} style={{ width: W * scale, height: H * scale }} />;
}
