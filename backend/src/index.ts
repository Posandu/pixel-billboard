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

const processor = createProcessor({
  cfg: config,
  chain,
  storage,
  drawings,
  ping: (msg) => app.server?.publish(SCREEN_TOPIC, JSON.stringify(msg)),
});
const app = createApp({ contract: config.contract, drawings, storage, status: processor.status }).listen(config.port);

setInterval(() => drawings.sweep(processor.neededShas()), 3600_000);

console.log(`backend on http://localhost:${config.port}  storage=${storage.name}  contract=${config.contract}`);
await processor.start();

// The Walrus/Sui SDKs sometimes leave a failed network call unawaited (e.g. a dropped gRPC socket while a
// store is retrying). Log it instead of letting it take the whole backend down; the bid just retries.
process.on("unhandledRejection", (e) => console.error("[unhandled]", (e as Error)?.message ?? e));

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    processor.stop();
    app.stop();
    process.exit(0);
  });
}
