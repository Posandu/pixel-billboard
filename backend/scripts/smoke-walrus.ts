export {};
// Stores one test frame on Walrus via Morse and reads it back from the aggregator.
process.env.CONTRACT_ADDRESS ||= "0x0000000000000000000000000000000000000000";
process.env.ARC_PRIVATE_KEY ||= `0x${"11".repeat(32)}`;
const { config } = await import("../src/config");
const { createStorage } = await import("../src/storage");
const { isFrameWithHash, sha256Hex } = await import("../src/frame");

const pixels = new Uint8Array(128 * 64);
for (let x = 0; x < 128; x++) pixels[x] = pixels[63 * 128 + x] = 1;
for (let y = 0; y < 64; y++) pixels[y * 128] = pixels[y * 128 + 127] = pixels[y * 128 + y * 2] = 1;
const bytes = new Uint8Array(1024);
pixels.forEach((on, i) => on && (bytes[i >> 3] |= 0x80 >> (i & 7)));
const sha = sha256Hex(bytes);

const started = Date.now();
const blobId = await createStorage({ ...config, storage: "morse" }).store(bytes, `smoke-${started}`);
console.log(`stored in ${((Date.now() - started) / 1000).toFixed(1)} s as ${blobId}`);

const url = `${config.aggregatorUrl}/v1/blobs/${blobId}`;
for (let attempt = 1; attempt <= 10; attempt++) {
  const res = await fetch(url).catch(() => null);
  if (res?.ok) {
    const ok = isFrameWithHash(new Uint8Array(await res.arrayBuffer()), sha);
    console.log(`${ok ? "PASS" : "FAIL"}  read back from the aggregator, sha256 ${ok ? "matches" : "differs"}\n${url}`);
    process.exit(ok ? 0 : 1);
  }
  console.log(`aggregator answered ${res?.status ?? "nothing"} (attempt ${attempt}), retrying…`);
  await Bun.sleep(3000);
}
console.log("FAIL  aggregator never served the blob");
process.exit(1);
