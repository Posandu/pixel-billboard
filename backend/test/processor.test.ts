import { expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Config } from "../src/config";
import { createProcessor } from "../src/processor";
import type { Storage } from "../src/storage";

const SHA = `0x${"c".repeat(64)}`;

function setup(storage: Storage) {
  const cfg = { dataDir: mkdtempSync(join(tmpdir(), "processor-")), pollMs: 50, aggregatorUrl: "http://127.0.0.1:1", maxStoresPerDay: 50 } as Config;
  const chain = {
    bidCount: async () => 1,
    bid: async () => ({ sha256Hash: SHA, blobId: "" }),
    attach: async () => "0xtx",
  } as never;
  const drawings = { get: async () => new Uint8Array(1024), remove: () => {} } as never;
  return createProcessor({ cfg, chain, storage, drawings, ping: () => {} });
}

test("waiting for Walrus to accept writes costs nothing", async () => {
  let stores = 0;
  let checks = 0;
  const processor = setup({
    name: "morse",
    notReady: async () => (checks++, "Walrus is changing epochs and refuses writes"),
    store: async () => (stores++, "blob"),
  });
  await processor.start();
  await Bun.sleep(1500);
  processor.stop();
  expect(checks).toBeGreaterThan(0);
  expect(stores).toBe(0);
  expect(processor.status.open).toEqual([1]);
});

test("a bid whose uploads keep failing is paid for at most 3 times", async () => {
  let stores = 0;
  const processor = setup({
    name: "morse",
    notReady: async () => null,
    store: async () => {
      stores++;
      throw new Error("upload relay timed out");
    },
  });
  await processor.start();
  for (let i = 0; i < 60 && processor.status.open.length + Number(stores < 3) > 0; i++) await Bun.sleep(500);
  await Bun.sleep(5000);
  processor.stop();
  expect(stores).toBe(3);
  expect(processor.status.open).toEqual([]);
}, 60_000);
