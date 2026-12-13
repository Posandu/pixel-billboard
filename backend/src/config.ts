import type { Address, Hex } from "viem";

const env = process.env;

function need(name: string): string {
  const v = env[name];
  if (!v) throw new Error(`Missing ${name} in backend/.env (see .env.example).`);
  return v;
}

const port = Number(env.PORT ?? 3000);
const storage = (env.STORAGE ?? "morse") as "morse" | "local";

export const config = {
  port,
  dataDir: env.DATA_DIR ?? "data",
  pollMs: Number(env.POLL_MS ?? 2000),

  rpcUrl: env.ARC_RPC_URL ?? "https://rpc.testnet.arc.io",
  chainId: Number(env.CHAIN_ID ?? 5042002),
  contract: need("CONTRACT_ADDRESS") as Address,
  ownerKey: need("ARC_PRIVATE_KEY") as Hex,

  storage,
  maxStoresPerDay: Number(env.MAX_STORES_PER_DAY ?? 50),
  aggregatorUrl:
    storage === "local"
      ? `http://127.0.0.1:${port}/mock-walrus`
      : (env.AGGREGATOR_URL ?? "https://aggregator.mainnet.walrus.mirai.cloud").replace(/\/$/, ""),
  morse: {
    network: (env.MORSE_NETWORK ?? "mainnet") as "testnet" | "mainnet",
    privateKey: env.MORSE_PRIVATE_KEY ?? "",
    publication: env.MORSE_PUBLICATION ?? "",
    publisherCap: env.MORSE_PUBLISHER_CAP ?? "",
    collection: env.MORSE_COLLECTION ?? "drawings",
    epochs: Number(env.MORSE_EPOCHS ?? 26),
    uploadRelay: env.MORSE_UPLOAD_RELAY ?? "https://upload-relay.mainnet.walrus.space",
  },
};

export type Config = typeof config;
