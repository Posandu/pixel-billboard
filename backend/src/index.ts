import { createApp, SCREEN_TOPIC } from "./app";
import { createChain } from "./chain";
import { config } from "./config";
import { createDrawingStore } from "./drawings";
import { createProcessor } from "./processor";
import { createStorage } from "./storage";

const chain = createChain(config);
const owner = await chain.owner().catch((e) => {
  throw new Error(`Can't read the contract at ${config.contract} on ${config.rpcUrl}: ${e.shortMessage ?? e.message}`);
});
if (owner.toLowerCase() !== chain.account.toLowerCase()) {
  throw new Error(`ARC_PRIVATE_KEY is for ${chain.account}, but the contract owner is ${owner}. Only the owner can attach blobs.`);
}

const storage = createStorage(config);
const drawings = createDrawingStore(config.dataDir);
drawings.sweep();
setInterval(() => drawings.sweep(), 3600_000);

const processor = createProcessor({
  cfg: config,
  chain,
  storage,
  drawings,
  ping: (msg) => app.server?.publish(SCREEN_TOPIC, JSON.stringify(msg)),
});
const app = createApp({ contract: config.contract, drawings, storage, status: processor.status }).listen(config.port);

console.log(`backend on http://localhost:${config.port}  storage=${storage.name}  contract=${config.contract}`);
await processor.start();

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    processor.stop();
    app.stop();
    process.exit(0);
  });
}
