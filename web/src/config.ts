import { defineChain, type Address } from "viem";

// Defaults match a fresh anvil with DeployLocal; see .env.arc.example for Arc testnet.
const env = import.meta.env;

export const config = {
  chainId: Number(env.VITE_CHAIN_ID ?? 31337),
  chainName: env.VITE_CHAIN_NAME ?? "Anvil (local)",
  rpcUrl: env.VITE_RPC_URL ?? "http://127.0.0.1:8545",
  explorer: env.VITE_EXPLORER ?? "",
  contract: (env.VITE_CONTRACT ?? "0x0165878A594ca255338adfa4d48449f69242Eb8F") as Address,
  usdc: (env.VITE_USDC ?? "0x5FbDB2315678afecb367f032d93F642f64180aa3") as Address,
  fromBlock: BigInt(env.VITE_FROM_BLOCK ?? 0),
  aggregator: (env.VITE_AGGREGATOR ?? "https://aggregator.mainnet.walrus.mirai.cloud").replace(/\/$/, ""),
  backend: (env.VITE_BACKEND_URL ?? "").replace(/\/$/, ""),
};

export const chain = defineChain({
  id: config.chainId,
  name: config.chainName,
  // Arc's native gas token is USDC with 18 decimals (the ERC-20 interface has 6).
  nativeCurrency: { name: "USDC", symbol: "USDC", decimals: 18 },
  rpcUrls: { default: { http: [config.rpcUrl] } },
  blockExplorers: config.explorer ? { default: { name: "Explorer", url: config.explorer } } : undefined,
  // Multicall3 is deployed on Arc; a plain local anvil doesn't have it.
  contracts: config.chainId === 31337 ? undefined : { multicall3: { address: "0xcA11bde05977b3631167028862bE2a173976CA11" } },
});
