// End-to-end check of the web app in a headless browser, against a local anvil chain.
//   anvil  (fresh, in another terminal)  +  forge script DeployLocal  first, then:  node e2e/e2e.mjs
// A stand-in on :8787 plays both the backend (POST /api/drawings) and a Walrus aggregator
// (GET /v1/blobs/<id>). The test itself does what the backend will do: attachBlob as the owner.
import { createServer } from "node:http";
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { chromium } from "playwright";
import { createPublicClient, createWalletClient, http, parseAbi } from "viem";
import { foundry } from "viem/chains";

const RPC = "http://127.0.0.1:8545";
const BOARD = "0x0165878A594ca255338adfa4d48449f69242Eb8F";
const OWNER = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266"; // anvil 0, deployed the board
const BIDDER = "0x90F79bf6EB2c4f870365E785982E1f101E93b906"; // anvil 3, has 1,000 MockUSDC
const SHOTS = process.env.SHOTS ?? "e2e/shots";
const abi = parseAbi([
  "function screen() view returns (uint256, bytes32, string)",
  "function attachBlob(uint256, string)",
]);
const pub = createPublicClient({ chain: foundry, transport: http(RPC) });
const owner = createWalletClient({ chain: foundry, transport: http(RPC), account: OWNER });

// ---------------------------------------------------------------- stand-in backend + aggregator
const drawings = new Map(); // sha -> bytes
const blobs = new Map(); // blobId -> bytes
const sha = (b) => "0x" + createHash("sha256").update(b).digest("hex");
const blobIdFor = (b) => createHash("sha256").update("blob:").update(b).digest("base64url").slice(0, 43);
const server = createServer((req, res) => {
  res.setHeader("access-control-allow-origin", "*");
  res.setHeader("access-control-allow-headers", "content-type");
  if (req.method === "OPTIONS") return res.end();
  if (req.method === "POST" && req.url === "/api/drawings") {
    const parts = [];
    req.on("data", (c) => parts.push(c));
    req.on("end", () => {
      const b = Buffer.concat(parts);
      if (b.length !== 1024) { res.statusCode = 400; return res.end("need 1024 bytes"); }
      drawings.set(sha(b), b);
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ sha256: sha(b) }));
    });
    return;
  }
  const m = req.url.match(/^\/v1\/blobs\/([A-Za-z0-9_-]+)$/);
  if (req.method === "GET" && m && blobs.has(m[1])) return res.end(blobs.get(m[1]));
  res.statusCode = 404;
  res.end();
}).listen(8787);

// ---------------------------------------------------------------- vite
const vite = spawn("bunx", ["vite", "--port", "5199", "--strictPort"], {
  env: { ...process.env, VITE_AGGREGATOR: "http://127.0.0.1:8787", VITE_BACKEND_URL: "http://127.0.0.1:8787" },
  stdio: ["ignore", "pipe", "inherit"],
});
await new Promise((ok) => vite.stdout.on("data", (d) => String(d).includes("5199") && ok()));

// ---------------------------------------------------------------- helpers
let failures = 0;
const check = (name, cond, extra = "") => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${extra ? `  (${extra})` : ""}`);
  if (!cond) failures++;
};
async function attach(blobBytes) {
  const [id] = await pub.readContract({ address: BOARD, abi, functionName: "screen" });
  const blobId = blobIdFor(blobBytes);
  blobs.set(blobId, blobBytes);
  const hash = await owner.writeContract({ address: BOARD, abi, functionName: "attachBlob", args: [id, blobId] });
  await pub.waitForTransactionReceipt({ hash });
  return id;
}
async function paidDrawing() {
  const [, paidSha] = await pub.readContract({ address: BOARD, abi, functionName: "screen" });
  return drawings.get(paidSha.toLowerCase());
}

// ---------------------------------------------------------------- browser
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
const consoleErrors = [];
page.on("console", (m) => m.type() === "error" && consoleErrors.push(m.text()));
page.on("pageerror", (e) => consoleErrors.push(e.message));

// Test wallet: an EIP-1193 provider that forwards to anvil, whose dev accounts are unlocked.
await page.addInitScript(([rpc, account]) => {
  let id = 0;
  const call = async (method, params = []) => {
    const r = await fetch(rpc, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }) });
    const j = await r.json();
    if (j.error) throw Object.assign(new Error(j.error.message), { code: j.error.code, data: j.error.data });
    return j.result;
  };
  window.ethereum = {
    request: async ({ method, params }) => {
      // Like a real wallet: no accounts until the site asks to connect.
      if (method === "eth_requestAccounts") { window.__connected = true; return [account]; }
      if (method === "eth_accounts") return window.__connected ? [account] : [];
      if (method === "wallet_switchEthereumChain" || method === "wallet_addEthereumChain") return null;
      return call(method, params);
    },
    on() {},
    removeListener() {},
  };
}, [RPC, BIDDER]);

const msg = () => page.getByTestId("screen-message").textContent({ timeout: 1000 }).catch(() => null);
const waitMsg = async (re, ms = 15000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const t = await msg();
    if (re.test(t ?? "")) return t;
    await page.waitForTimeout(250);
  }
  return await msg();
};
async function draw(from, to) {
  const box = await page.getByTestId("editor-canvas").boundingBox();
  await page.mouse.move(box.x + box.width * from[0], box.y + box.height * from[1]);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) {
    await page.mouse.move(box.x + box.width * (from[0] + ((to[0] - from[0]) * i) / 10), box.y + box.height * (from[1] + ((to[1] - from[1]) * i) / 10));
  }
  await page.mouse.up();
}

try {
  await page.goto("http://localhost:5199/");
  check("empty screen says 'Bid to take this screen'", /Bid to take this screen/.test(await waitMsg(/Bid to take/)));
  check("minimum shows 0.10 USDC", (await page.getByTestId("min-bid").textContent()) === "0.10 USDC");
  check("bid button disabled before connecting", await page.getByTestId("bid-button").isDisabled());
  await page.screenshot({ path: `${SHOTS}/1-empty.png` });

  await page.getByRole("button", { name: "Connect wallet" }).click();
  await page.getByTestId("account").waitFor();
  check("connected shows account and balance", /0x90F7…b906 · 1000\.00 USDC/.test(await page.getByTestId("account").textContent()));
  check("bid button disabled while drawing is empty", await page.getByTestId("bid-button").isDisabled());

  // Draw an X and bid the minimum.
  await draw([0.1, 0.15], [0.9, 0.85]);
  await draw([0.9, 0.15], [0.1, 0.85]);
  await page.getByTestId("bid-button").click();
  await page.getByTestId("bid-status").getByText(/on the screen/).waitFor({ timeout: 20000 });
  check("bid 1 placed (approve + bid through the wallet)", true);
  check("backend received the drawing before the bid", drawings.size === 1);
  check("screen shows 'paid, storing on Walrus'", /Bid #1 paid[\s\S]*storing/.test(await waitMsg(/storing/)));

  // The 6-second lock: the button counts down.
  check("bid button locked right after a bid", /Locked for \d+s/.test(await page.getByTestId("bid-button").textContent()));
  check("minimum moved to 0.11", (await page.getByTestId("min-bid").textContent()) === "0.11 USDC");
  await page.screenshot({ path: `${SHOTS}/2-paid-storing.png` });

  // Backend's job: store and attach. Then the page must verify and draw it.
  const first = await paidDrawing();
  check("paid sha256 on chain matches the uploaded drawing", !!first);
  await attach(first);
  await page.waitForFunction(() => !document.querySelector("[data-testid=screen-message]"), null, { timeout: 15000 });
  check("screen draws the drawing once the hash matches", (await page.getByTestId("screen-meta").textContent()).includes("sha256 matches"));
  await page.screenshot({ path: `${SHOTS}/3-verified.png` });

  // Second bid after the lock, then a cheating attach: wrong bytes for the paid hash.
  await page.waitForFunction(() => /Bid and show it/.test(document.querySelector("[data-testid=bid-button]")?.textContent ?? ""), null, { timeout: 15000 });
  await draw([0.2, 0.5], [0.8, 0.5]);
  await page.getByTestId("bid-button").click();
  await page.getByTestId("bid-status").getByText(/on the screen/).waitFor({ timeout: 20000 });
  check("bid 2 placed after the lock", true);
  const forged = Buffer.from((await paidDrawing()).map((b) => b ^ 0xff));
  await attach(forged);
  check("wrong blob shows TAMPERED", /TAMPERED/.test(await waitMsg(/TAMPERED/)));
  await page.screenshot({ path: `${SHOTS}/4-tampered.png` });

  // Too-low amount is caught before the wallet.
  await page.getByTestId("amount").fill("0.05");
  check("too-low amount disables the button", await page.getByTestId("bid-button").isDisabled());
  check("too-low amount explains the minimum", /At least 0\.\d\d USDC/.test(await page.getByTestId("bid-status").textContent()));

  // History.
  await page.goto("http://localhost:5199/#/history");
  await page.getByTestId("history-entry").nth(1).waitFor({ timeout: 15000 });
  await page.waitForTimeout(1500);
  const entries = await page.getByTestId("history-entry").allTextContents();
  check("history lists both bids", entries.length === 2, `${entries.length}`);
  check("history: #2 TAMPERED, #1 verified", /#2[\s\S]*TAMPERED/.test(entries[0]) && /#1[\s\S]*verified/.test(entries[1]));
  await page.screenshot({ path: `${SHOTS}/5-history.png`, fullPage: true });

  check("no console errors", consoleErrors.length === 0, consoleErrors.slice(0, 3).join(" | "));
} catch (e) {
  failures++;
  console.log("FAIL  crashed:", e.message);
  await page.screenshot({ path: `${SHOTS}/crash.png` }).catch(() => {});
} finally {
  await browser.close();
  vite.kill();
  server.close();
}
console.log(failures ? `\n${failures} failed` : "\nall passed");
process.exit(failures ? 1 : 0);
