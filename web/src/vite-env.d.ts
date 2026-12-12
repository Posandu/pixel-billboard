/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_CHAIN_ID?: string;
  readonly VITE_CHAIN_NAME?: string;
  readonly VITE_RPC_URL?: string;
  readonly VITE_EXPLORER?: string;
  readonly VITE_CONTRACT?: string;
  readonly VITE_USDC?: string;
  readonly VITE_FROM_BLOCK?: string;
  readonly VITE_AGGREGATOR?: string;
  readonly VITE_BACKEND_URL?: string;
}

interface Window {
  ethereum?: import("viem").EIP1193Provider;
}
