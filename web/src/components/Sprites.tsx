
// Pixel-art stickers drawn from little colour masks. The ink outline and the stepped shadow are generated,
// so every sprite gets the same treatment as the screen it floats around.
const COLORS: Record<string, string> = { o: "#ff4f1a", a: "#ffb02e", d: "#e08a00", w: "#fffaf0", m: "#3fd39a", s: "#7cc4ff", p: "#ff8fc4" };
const INK = "#17140f";

const SPRITES = {
  heart: [".oo.oo.", "owooooo", "ooooooo", ".ooooo.", "..ooo..", "...o..."],
  coin: ["..aaaa..", ".adddda.", "adwaaada", "adaaaada", "adaaaada", "adaaaada", ".adddda.", "..aaaa.."],
  star: ["...m...", "..mmm..", "mmmmmmm", ".mmmmm.", "..mmm..", ".mm.mm.", "mm...mm"],
  cursor: ["w.....", "ww....", "www...", "wwww..", "wwwww.", "wwwwww", "www...", "w.ww..", "...ww."],
  bolt: ["...ss", "..ss.", ".sss.", "sssss", ".sss.", ".ss..", "ss..."],
} as const;
export type SpriteName = keyof typeof SPRITES;

function Sprite({ name }: { name: SpriteName }) {
  const rows = SPRITES[name];
  const h = rows.length, w = rows[0].length;
  const fill = (x: number, y: number) => y >= 0 && y < h && x >= 0 && x < w && rows[y][x] !== ".";
  const cells: { x: number; y: number; c: string }[] = [];
  for (let y = -1; y <= h; y++)
    for (let x = -1; x <= w; x++) {
      if (fill(x, y)) cells.push({ x, y, c: COLORS[rows[y][x]] });
      else if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => fill(x + dx, y + dy))) cells.push({ x, y, c: INK });
    }
  const S = 10;
  return (
    <svg viewBox={`${-S} ${-S} ${(w + 3) * S} ${(h + 3) * S}`} shapeRendering="crispEdges" aria-hidden="true">
      {cells.map(({ x, y }) => <rect key={`s${x},${y}`} x={(x + 1) * S} y={(y + 1) * S} width={S} height={S} fill={INK} />)}
      {cells.map(({ x, y, c }) => <rect key={`${x},${y}`} x={x * S} y={y * S} width={S} height={S} fill={c} />)}
    </svg>
  );
}

const PLACES: { name: SpriteName; cls: string }[] = [
  { name: "heart", cls: "sp-heart" },
  { name: "coin", cls: "sp-coin" },
  { name: "star", cls: "sp-star" },
  { name: "cursor", cls: "sp-cursor" },
  { name: "bolt", cls: "sp-bolt" },
];

/** Stickers around the screen: still, so the live screen stays the thing that moves. */
export function Stickers() {
  return (
    <>
      {PLACES.map(({ name, cls }) => (
        <div key={name} className={`sticker ${cls}`}><Sprite name={name} /></div>
      ))}
    </>
  );
}

/** A one-off burst of pixels: for the rare, happy moment you take the screen. */
export function Confetti() {
  const bits = Array.from({ length: 28 }, (_, i) => {
    const a = (i / 28) * Math.PI * 2 + (i % 3) * 0.2;
    const r = 90 + ((i * 37) % 70);
    return { x: Math.cos(a) * r, y: Math.sin(a) * r - 40, c: Object.values(COLORS)[i % 7], d: (i % 5) * 18 };
  });
  return (
    <div className="confetti" aria-hidden="true">
      {bits.map((b, i) => (
        <i key={i} style={{ "--x": `${b.x}px`, "--y": `${b.y}px`, background: b.c, animationDelay: `${b.d}ms` } as React.CSSProperties} />
      ))}
    </div>
  );
}
