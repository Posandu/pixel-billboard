export const FRAME_BYTES = 1024;

export const sha256Hex = (bytes: Uint8Array): `0x${string}` =>
  `0x${new Bun.CryptoHasher("sha256").update(bytes).digest("hex")}`;

export const isFrameWithHash = (bytes: Uint8Array, sha: string) =>
  bytes.length === FRAME_BYTES && sha256Hex(bytes) === sha.toLowerCase();
