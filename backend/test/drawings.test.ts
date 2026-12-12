import { expect, test } from "bun:test";
import { mkdtempSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createDrawingStore } from "../src/drawings";

test("sweep deletes old drawings except the ones paid bids still need", async () => {
  const dir = mkdtempSync(join(tmpdir(), "drawings-"));
  const drawings = createDrawingStore(dir);
  const needed = `0x${"a".repeat(64)}`;
  const stale = `0x${"b".repeat(64)}`;
  const old = new Date(Date.now() - 2 * 86400_000);
  for (const sha of [needed, stale]) {
    await drawings.put(sha, new Uint8Array(1024));
    utimesSync(join(dir, "drawings", `${sha.slice(2)}.bin`), old, old);
  }

  drawings.sweep(new Set([needed]));

  expect(await drawings.get(needed)).not.toBeNull();
  expect(await drawings.get(stale)).toBeNull();
});
