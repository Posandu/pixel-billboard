import { mkdirSync, readdirSync, statSync, unlinkSync } from "node:fs";
import { join } from "node:path";

const DAY_MS = 24 * 3600_000;

/** Uploaded drawings waiting for a paid bid, on disk so a restart doesn't lose them. */
export function createDrawingStore(dataDir: string, maxFiles = 2000) {
  const root = join(dataDir, "drawings");
  mkdirSync(root, { recursive: true });
  const file = (sha: string) => Bun.file(join(root, `${sha.toLowerCase().replace(/^0x/, "")}.bin`));

  return {
    async put(sha: string, bytes: Uint8Array) {
      if (readdirSync(root).length >= maxFiles) throw new Error("too many pending drawings, try again later");
      await Bun.write(file(sha), bytes);
    },
    async get(sha: string) {
      const f = file(sha);
      return (await f.exists()) ? new Uint8Array(await f.arrayBuffer()) : null;
    },
    remove: (sha: string) => file(sha).delete().catch(() => {}),
    /** Deletes drawings older than a day that no paid bid is waiting on. */
    sweep(keep: Set<string>, maxAgeMs = DAY_MS) {
      const cutoff = Date.now() - maxAgeMs;
      for (const name of readdirSync(root)) {
        const p = join(root, name);
        if (!keep.has(`0x${name.replace(/\.bin$/, "")}`) && statSync(p).mtimeMs < cutoff) unlinkSync(p);
      }
    },
  };
}

export type DrawingStore = ReturnType<typeof createDrawingStore>;
