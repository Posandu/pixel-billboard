import { useCallback, useEffect, useRef, useState } from "react";
import { blank, ditherImage, H, W, type Pixels } from "../lib/pixels";
import { Oled } from "./Oled";

type Tool = "pen" | "eraser";
const SCALE = 5;

export function Editor({ pixels, onChange }: { pixels: Pixels; onChange: (p: Pixels) => void }) {
  const [tool, setTool] = useState<Tool>("pen");
  const [size, setSize] = useState(1);
  const undo = useRef<Pixels[]>([]);
  const drawing = useRef<{ last: [number, number] | null; next: Pixels } | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const commit = useCallback(
    (next: Pixels) => {
      undo.current.push(pixels);
      if (undo.current.length > 50) undo.current.shift();
      onChange(next);
    },
    [pixels, onChange],
  );

  const at = (e: React.PointerEvent): [number, number] => {
    const r = wrap.current!.getBoundingClientRect();
    return [Math.floor(((e.clientX - r.left) / r.width) * W), Math.floor(((e.clientY - r.top) / r.height) * H)];
  };

  const stamp = (p: Pixels, x: number, y: number) => {
    const v = tool === "pen" ? 1 : 0;
    const o = Math.floor((size - 1) / 2);
    for (let dy = 0; dy < size; dy++)
      for (let dx = 0; dx < size; dx++) {
        const px = x + dx - o;
        const py = y + dy - o;
        if (px >= 0 && px < W && py >= 0 && py < H) p[py * W + px] = v;
      }
  };

  // Bresenham between pointer samples so fast strokes don't leave gaps.
  const line = (p: Pixels, [x0, y0]: [number, number], [x1, y1]: [number, number]) => {
    const dx = Math.abs(x1 - x0);
    const dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      stamp(p, x0, y0);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  };

  const down = (e: React.PointerEvent) => {
    (e.target as Element).setPointerCapture(e.pointerId);
    undo.current.push(pixels);
    const next = pixels.slice();
    const pt = at(e);
    stamp(next, ...pt);
    drawing.current = { last: pt, next };
    onChange(next.slice());
  };
  const move = (e: React.PointerEvent) => {
    const d = drawing.current;
    if (!d) return;
    const pt = at(e);
    line(d.next, d.last ?? pt, pt);
    d.last = pt;
    onChange(d.next.slice());
  };
  const up = () => (drawing.current = null);

  const doUndo = useCallback(() => {
    const prev = undo.current.pop();
    if (prev) onChange(prev);
  }, [onChange]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "z") { e.preventDefault(); doUndo(); }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [doUndo]);

  const importImage = async (file: File) => {
    const bmp = await createImageBitmap(file);
    commit(ditherImage(bmp));
  };

  return (
    <div className="editor">
      <div className="toolbar" role="toolbar" aria-label="Drawing tools">
        <div className="seg">
          <button aria-pressed={tool === "pen"} onClick={() => setTool("pen")}>Pen</button>
          <button aria-pressed={tool === "eraser"} onClick={() => setTool("eraser")}>Eraser</button>
        </div>
        <div className="seg" aria-label="Brush size">
          {[1, 2, 4].map((s) => (
            <button key={s} aria-pressed={size === s} onClick={() => setSize(s)}>{s}px</button>
          ))}
        </div>
        <div className="seg">
          <button onClick={doUndo}>Undo</button>
          <button onClick={() => commit(pixels.map((v) => 1 - v))}>Invert</button>
          <button onClick={() => commit(blank())}>Clear</button>
        </div>
        <button onClick={() => fileInput.current?.click()}>Image…</button>
        <input
          ref={fileInput}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) importImage(f);
            e.target.value = "";
          }}
        />
      </div>
      <div
        ref={wrap}
        className="canvas-wrap"
        data-testid="editor-canvas"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
      >
        <Oled pixels={pixels} scale={SCALE} chrome={82} />
      </div>
    </div>
  );
}
