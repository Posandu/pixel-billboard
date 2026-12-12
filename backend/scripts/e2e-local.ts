// Runs the real server against a fresh `anvil --block-time 1` with DeployLocal deployed.
import { createPublicClient, createWalletClient, http, parseAbi, type Hex } from "viem";
import { foundry } from "viem/chains";
import { sha256Hex } from "../src/frame";

const RPC = "http://127.0.0.1:8545";
const BOARD = "0x0165878A594ca255338adfa4d48449f69242Eb8F";
const USDC = "0x5FbDB2315678afecb367f032d93F642f64180aa3";
const BIDDER = "0x90F79bf6EB2c4f870365E785982E1f101E93b906";
// anvil account 0's public dev key (owner of the local deployment). Never use it anywhere real.
const ANVIL_OWNER_KEY = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";
const PORT = 3999;
const API = `http://127.0.0.1:${PORT}`;

const pub = createPublicClient({ chain: foundry, transport: http(RPC) });
const bidder = createWalletClient({ chain: foundry, transport: http(RPC), account: BIDDER });
const abi = parseAbi([
  "function approve(address,uint256) returns (bool)",
  "function bid(uint256,bytes32) returns (uint256)",
  "function minBid() view returns (uint256)",
  "function lockedUntil() view returns (uint256)",
  "function screen() view returns (uint256,bytes32,string)",
]);

let failures = 0;
const check = (name: string, ok: boolean, extra = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? `  (${extra})` : ""}`);
  if (!ok) failures++;
};
const drawing = (seed: number) => {
  const b = new Uint8Array(1024);
  for (let i = 0; i < b.length; i++) b[i] = (i * 31 + seed * 97) & 0xff;
  return b;
};
async function bid(sha: Hex) {
  for (;;) {
    const [until, block] = await Promise.all([pub.readContract({ address: BOARD, abi, functionName: "lockedUntil" }), pub.getBlock()]);
    if (block.timestamp >= until) break;
    await Bun.sleep(500);
  }
  const min = await pub.readContract({ address: BOARD, abi, functionName: "minBid" });
  const h = await bidder.writeContract({ address: BOARD, abi, functionName: "bid", args: [min, sha] });
  await pub.waitForTransactionReceipt({ hash: h });
}
async function waitForBlob(id: number, ms = 20_000): Promise<string> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const [bidId, , blobId] = await pub.readContract({ address: BOARD, abi, functionName: "screen" });
    if (Number(bidId) === id && blobId) return blobId;
    await Bun.sleep(300);
  }
  return "";
}

const dataDir = `/tmp/billboard-e2e-${Date.now()}`;
const logs: string[] = [];
const upload = (bytes: Uint8Array) =>
  fetch(`${API}/api/drawings`, { method: "POST", headers: { "content-type": "application/octet-stream" }, body: bytes as BodyInit });
type St = { bidCount: number; open: number[]; lastError: string | null };
const status = async () => (await (await fetch(`${API}/api/status`)).json()) as St;

async function startServer() {
  const server = Bun.spawn(["bun", "run", "src/index.ts"], {
    env: {
      ...process.env,
      PORT: String(PORT),
      STORAGE: "local",
      DATA_DIR: dataDir,
      POLL_MS: "500",
      ARC_RPC_URL: RPC,
      CHAIN_ID: "31337",
      CONTRACT_ADDRESS: BOARD,
      ARC_PRIVATE_KEY: ANVIL_OWNER_KEY,
    },
    stdout: "pipe",
    stderr: "inherit",
  });
  (async () => {
    for await (const chunk of server.stdout) logs.push(...new TextDecoder().decode(chunk).split("\n").filter(Boolean));
  })();
  for (let i = 0; i < 50 && !(await fetch(API).then((r) => r.ok).catch(() => false)); i++) await Bun.sleep(200);
  return server;
}

let server = await startServer();

try {
  check("backend is up", await fetch(API).then((r) => r.ok).catch(() => false));

  const wsMsgs: { type: string; bidId?: number; stage?: string; blobId?: string }[] = [];
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/screen`);
  ws.onmessage = (e) => wsMsgs.push(JSON.parse(String(e.data)));
  await new Promise((ok) => (ws.onopen = ok));
  await Bun.sleep(200);
  check("/screen says hello on connect", wsMsgs[0]?.type === "hello");

  const bad = await fetch(`${API}/api/drawings`, { method: "POST", headers: { "content-type": "application/octet-stream" }, body: new Uint8Array(10) });
  check("rejects a drawing that isn't 1,024 bytes", bad.status === 400);

  const d1 = drawing(1);
  const up = await upload(d1);
  const upJson = (await up.json()) as { sha256: string };
  check("upload returns the drawing's sha256", up.ok && upJson.sha256 === sha256Hex(d1));

  await bidder.writeContract({ address: USDC, abi, functionName: "approve", args: [BOARD, 1_000_000_000n] }).then((h) => pub.waitForTransactionReceipt({ hash: h }));
  await bid(sha256Hex(d1));
  const blob1 = await waitForBlob(1);
  check("backend stored bid #1 and attached the blob", !!blob1, blob1);
  const served = new Uint8Array(await (await fetch(`${API}/mock-walrus/v1/blobs/${blob1}`)).arrayBuffer());
  check("blob served back hashes to the paid sha256", sha256Hex(served) === sha256Hex(d1));
  const gotStored = () => wsMsgs.some((m) => m.bidId === 1 && m.stage === "stored" && m.blobId === blob1);
  const t0 = Date.now();
  while (!gotStored() && Date.now() - t0 < 5000) await Bun.sleep(50);
  check("/screen got 'paid' then 'stored' for bid #1",
    wsMsgs.some((m) => m.bidId === 1 && m.stage === "paid") && gotStored(), `stored ping ${Date.now() - t0} ms after the blob was on chain`);

  const d2 = drawing(2);
  await bid(sha256Hex(d2));
  await Bun.sleep(1500);
  const [, , beforeUpload] = await pub.readContract({ address: BOARD, abi, functionName: "screen" });
  check("bid #2 without a drawing waits (no blob yet)", beforeUpload === "");
  await upload(d2);
  const blob2 = await waitForBlob(2);
  check("drawing uploaded after the bid still gets stored and attached", !!blob2);

  await upload(d1);
  await bid(sha256Hex(d1));
  const blob3 = await waitForBlob(3);
  check("same drawing as bid #1 reuses its blob", blob3 === blob1);

  let st = {} as St;
  for (let i = 0; i < 20; i++) {
    st = await status();
    if (st.open.length === 0) break;
    await Bun.sleep(250);
  }
  check("status: 3 bids, nothing open, no errors", st.bidCount === 3 && st.open.length === 0 && !st.lastError, JSON.stringify(st));
  ws.close();

  const d4 = drawing(4);
  await bid(sha256Hex(d4));
  for (let i = 0; i < 20 && !(await status()).open.includes(4); i++) await Bun.sleep(250);
  server.kill();
  await server.exited;
  server = await startServer();
  check("after a restart, bid #4 is still waiting", (await status()).open.includes(4));
  await upload(d4);
  check("and gets stored once its drawing arrives", !!(await waitForBlob(4)));
} catch (e) {
  failures++;
  console.log("FAIL  crashed:", (e as Error).message);
} finally {
  server.kill();
}
console.log("\nbackend log:\n  " + logs.join("\n  "));
console.log(failures ? `\n${failures} failed` : "\nall passed");
process.exit(failures ? 1 : 0);
