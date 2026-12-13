import { mkdirSync } from "node:fs";
import { join } from "node:path";
import {
  addEntryFromBytes,
  DefaultWalrusWriteAdapter,
  KeypairAdapter,
  morseConfig,
  toPublicationId,
  toPublisherCapId,
} from "@arcadiasystems/morse-sdk";
import { SuiGrpcClient } from "@mysten/sui/grpc";
import { WalrusClient } from "@mysten/walrus";
import { Ed25519Keypair } from "@mysten/sui/keypairs/ed25519";
import type { Config } from "./config";
import { sha256Hex } from "./frame";

export type Storage = {
  name: "morse" | "local";
  store(bytes: Uint8Array, entryName: string): Promise<string>;
  /** Why an upload would fail right now (checked for free before paying), or null if it can go ahead. */
  notReady?(): Promise<string | null>;
  serve?(blobId: string): Promise<Uint8Array | null>;
};

export function createStorage(cfg: Config): Storage {
  return cfg.storage === "local" ? createLocalStorage(cfg.dataDir) : createMorseStorage(cfg.morse);
}

function createMorseStorage(m: Config["morse"]): Storage {
  if (!m.privateKey) throw new Error("Missing MORSE_PRIVATE_KEY (suiprivkey1...) in backend/.env");
  if (!m.publication || !m.publisherCap) throw new Error("Missing MORSE_PUBLICATION / MORSE_PUBLISHER_CAP. Run `bun run setup:morse` once.");

  const config = morseConfig({ network: m.network });
  const client = new SuiGrpcClient({ network: m.network, baseUrl: config.rpcUrl });
  const keypair = Ed25519Keypair.fromSecretKey(m.privateKey);
  const adapter = new KeypairAdapter(keypair, client);
  const walrus = DefaultWalrusWriteAdapter.fromConfig(
    {
      network: m.network,
      suiClient: client,
      ...(m.uploadRelay && { uploadRelay: { host: m.uploadRelay, sendTip: { max: 10_000_000 } } }),
    } as never,
    keypair,
  );
  const walrusReader = new WalrusClient({ network: m.network, suiClient: client as never });

  return {
    name: "morse",
    async notReady() {
      try {
        const { epoch_state } = (await walrusReader.stakingState()) as { epoch_state: { $kind: string } };
        return epoch_state.$kind === "EpochChangeSync" ? "Walrus is changing epochs and refuses writes" : null;
      } catch (e) {
        return `couldn't check Walrus (${(e as Error).message})`;
      }
    },
    async store(bytes, entryName) {
      const { blobId } = await addEntryFromBytes(adapter, config, {
        walrus,
        publicationId: toPublicationId(m.publication),
        publisherCapId: toPublisherCapId(m.publisherCap),
        collectionName: m.collection,
        name: entryName,
        bytes,
        contentType: "application/octet-stream",
        upload: { epochs: m.epochs, deletable: true },
      });
      return blobId;
    },
  };
}

/** Local dev stand-in: blobs on disk, served at /mock-walrus like an aggregator. */
function createLocalStorage(dataDir: string): Storage {
  const root = join(dataDir, "local-walrus");
  mkdirSync(root, { recursive: true });
  return {
    name: "local",
    async store(bytes) {
      const id = Buffer.from(sha256Hex(bytes).slice(2), "hex").toString("base64url").slice(0, 43);
      await Bun.write(join(root, id), bytes);
      return id;
    },
    async serve(blobId) {
      if (!/^[A-Za-z0-9_-]{1,64}$/.test(blobId)) return null;
      const f = Bun.file(join(root, blobId));
      return (await f.exists()) ? new Uint8Array(await f.arrayBuffer()) : null;
    },
  };
}
