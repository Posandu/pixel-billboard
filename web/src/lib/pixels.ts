// Shared with the backend and firmware: 128x64 at 1 bit = 1,024 bytes, row-major from the top-left,
// highest bit = leftmost pixel, 1 = lit. Bidders pay for the sha256 of exactly these bytes.

export const W = 128;
export const H = 64;
export const FRAME_BYTES = (W * H) / 8;

/** One byte per pixel (0 or 1); easier to edit than packed bits. */
export type Pixels = Uint8Array;

export const blank = (): Pixels => new Uint8Array(W * H);

export function encode(p: Pixels): Uint8Array {
  const out = new Uint8Array(FRAME_BYTES);
  for (let i = 0; i < W * H; i++) if (p[i]) out[i >> 3] |= 0x80 >> (i & 7);
  return out;
}

export function decode(bytes: Uint8Array): Pixels {
  const p = blank();
  for (let i = 0; i < W * H; i++) p[i] = (bytes[i >> 3] >> (7 - (i & 7))) & 1;
  return p;
}

export async function sha256Hex(bytes: Uint8Array): Promise<`0x${string}`> {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes as BufferSource));
  return `0x${Array.from(d, (b) => b.toString(16).padStart(2, "0")).join("")}`;
}

export const isEmpty = (p: Pixels) => !p.some((v) => v);

/** Cover-fits an image to 128x64 and Floyd–Steinberg dithers it to 1 bit. */
export function ditherImage(img: CanvasImageSource & { width: number; height: number }): Pixels {
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  const scale = Math.max(W / img.width, H / img.height);
  const dw = img.width * scale;
  const dh = img.height * scale;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, W, H);
  ctx.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
  const { data } = ctx.getImageData(0, 0, W, H);

  const g = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) g[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];

  const p = blank();
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const lit = g[i] >= 128;
      p[i] = lit ? 1 : 0;
      const err = g[i] - (lit ? 255 : 0);
      if (x + 1 < W) g[i + 1] += (err * 7) / 16;
      if (y + 1 < H) {
        if (x > 0) g[i + W - 1] += (err * 3) / 16;
        g[i + W] += (err * 5) / 16;
        if (x + 1 < W) g[i + W + 1] += err / 16;
      }
    }
  }
  return p;
}
