// One-time: creates the Morse publication and collection, and writes their IDs to backend/.env.
import { createCollection, createPublication, KeypairAdapter, morseConfig } from "@arcadiasystems/morse-sdk";
import { SuiGrpcClient } from "@mysten/sui/grpc";
import { Ed25519Keypair } from "@mysten/sui/keypairs/ed25519";

const { MORSE_PRIVATE_KEY, MORSE_PUBLICATION, MORSE_COLLECTION = "drawings" } = process.env;
const network = (process.env.MORSE_NETWORK ?? "mainnet") as "testnet" | "mainnet";
if (!MORSE_PRIVATE_KEY) throw new Error("Set MORSE_PRIVATE_KEY in backend/.env first.");
if (MORSE_PUBLICATION) {
  console.log(`MORSE_PUBLICATION is already set (${MORSE_PUBLICATION}).`);
  process.exit(0);
}

const config = morseConfig({ network });
const client = new SuiGrpcClient({ network, baseUrl: config.rpcUrl });
const keypair = Ed25519Keypair.fromSecretKey(MORSE_PRIVATE_KEY);
const adapter = new KeypairAdapter(keypair, client);

const slug = `pixel-billboard-${Date.now().toString(36)}`;
const pub = await createPublication(adapter, config, { name: "Pixel Billboard", slug });
console.log(`publication ${pub.publicationId} (${slug})\npublisherCap ${pub.publisherCapId}`);
await createCollection(adapter, config, {
  publicationId: pub.publicationId,
  publisherCapId: pub.publisherCapId,
  name: MORSE_COLLECTION,
  storageMode: "blob",
} as never);
console.log(`collection "${MORSE_COLLECTION}" created`);

let env = await Bun.file(".env").text();
for (const [key, value] of [["MORSE_PUBLICATION", pub.publicationId], ["MORSE_PUBLISHER_CAP", pub.publisherCapId]]) {
  const line = new RegExp(`^${key}=.*$`, "m");
  env = line.test(env) ? env.replace(line, `${key}=${value}`) : `${env.trimEnd()}\n${key}=${value}\n`;
}
await Bun.write(".env", env);
console.log("wrote the IDs to backend/.env");
