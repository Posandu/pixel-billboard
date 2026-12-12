import { cors } from "@elysiajs/cors";
import { Elysia } from "elysia";
import type { Address } from "viem";
import type { DrawingStore } from "./drawings";
import { FRAME_BYTES, sha256Hex } from "./frame";
import type { Storage } from "./storage";

export const SCREEN_TOPIC = "screen";

export function createApp(deps: {
  contract: Address;
  drawings: DrawingStore;
  storage: Storage;
  status: { bidCount: number };
}) {
  const { contract, drawings, storage, status } = deps;

  return new Elysia()
    .use(cors())
    .get("/", () => ({ ok: true }))
    .get("/api/status", () => ({ storage: storage.name, contract, ...status }))
    .post(
      "/api/drawings",
      async ({ body, status: reply }) => {
        const bytes = new Uint8Array(body as ArrayBuffer);
        if (bytes.length !== FRAME_BYTES) return reply(400, { error: `expected ${FRAME_BYTES} bytes, got ${bytes.length}` });
        const sha256 = sha256Hex(bytes);
        try {
          await drawings.put(sha256, bytes);
        } catch (e) {
          return reply(503, { error: (e as Error).message });
        }
        return { sha256 };
      },
      { parse: "arrayBuffer" },
    )
    .ws("/screen", {
      open(ws) {
        ws.subscribe(SCREEN_TOPIC);
        ws.send(JSON.stringify({ type: "hello", bidId: status.bidCount }));
      },
    })
    .get("/mock-walrus/v1/blobs/:id", async ({ params, set, status: reply }) => {
      const bytes = await storage.serve?.(params.id);
      if (!bytes) return reply(404, "not found");
      set.headers["content-type"] = "application/octet-stream";
      return bytes;
    });
}
