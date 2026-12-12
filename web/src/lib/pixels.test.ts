import { describe, expect, test } from "bun:test";
import { blank, decode, encode, FRAME_BYTES, H, sha256Hex, W } from "./pixels";

describe("frame format", () => {
  test("is 1,024 bytes", () => {
    expect(encode(blank()).length).toBe(FRAME_BYTES);
    expect(FRAME_BYTES).toBe(1024);
  });

  test("top-left pixel is the highest bit of byte 0 (drawBitmap order)", () => {
    const p = blank();
    p[0] = 1;
    expect(encode(p)[0]).toBe(0x80);
  });

  test("pixel 7 of row 0 is the lowest bit of byte 0; row 1 starts at byte 16", () => {
    const p = blank();
    p[7] = 1;
    p[W] = 1;
    const b = encode(p);
    expect(b[0]).toBe(0x01);
    expect(b[16]).toBe(0x80);
  });

  test("bottom-right pixel is the lowest bit of the last byte", () => {
    const p = blank();
    p[W * H - 1] = 1;
    expect(encode(p)[FRAME_BYTES - 1]).toBe(0x01);
  });

  test("decode(encode(x)) == x", () => {
    const p = blank();
    for (let i = 0; i < p.length; i++) p[i] = (i * 2654435761) % 7 < 3 ? 1 : 0;
    expect(decode(encode(p))).toEqual(p);
  });

  test("sha256 matches a known value", async () => {
    // sha256 of 1,024 zero bytes
    expect(await sha256Hex(new Uint8Array(1024))).toBe("0x5f70bf18a086007016e948b04aed3b82103a36bea41755b6cddfaf10ace3c6ef");
  });
});
