import { createPublicClient, createWalletClient, defineChain, http, parseAbi, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import type { Config } from "./config";

const abi = parseAbi([
  "function owner() view returns (address)",
  "function bidCount() view returns (uint256)",
  "function bids(uint256) view returns (address bidder, uint64 at, uint256 amount, bytes32 sha256Hash, string blobId)",
  "function attachBlob(uint256 bidId, string blobId)",
]);

export function createChain(cfg: Config) {
  const chain = defineChain({
    id: cfg.chainId,
    name: "billboard",
    nativeCurrency: { name: "USDC", symbol: "USDC", decimals: 18 },
    rpcUrls: { default: { http: [cfg.rpcUrl] } },
  });
  const account = privateKeyToAccount(cfg.ownerKey);
  // viem's default 4 s receipt polling would delay the screen ping on a sub-second chain.
  const pub = createPublicClient({ chain, transport: http(), pollingInterval: 500 });
  const wallet = createWalletClient({ chain, account, transport: http() });
  const contract = { address: cfg.contract, abi } as const;

  // attachBlob calls run one at a time so they never race for a nonce.
  let queue: Promise<unknown> = Promise.resolve();

  return {
    account: account.address,
    owner: () => pub.readContract({ ...contract, functionName: "owner" }),
    bidCount: async () => Number(await pub.readContract({ ...contract, functionName: "bidCount" })),
    async bid(id: number) {
      const [, , , sha256Hash, blobId] = await pub.readContract({ ...contract, functionName: "bids", args: [BigInt(id)] });
      return { sha256Hash: sha256Hash.toLowerCase() as Hex, blobId };
    },
    attach(id: number, blobId: string): Promise<Hex> {
      const run = queue.then(async () => {
        const hash = await wallet.writeContract({ ...contract, functionName: "attachBlob", args: [BigInt(id), blobId] });
        const { status } = await pub.waitForTransactionReceipt({ hash, timeout: 120_000 });
        if (status !== "success") throw new Error(`attachBlob reverted (${hash})`);
        return hash;
      });
      queue = run.catch(() => {});
      return run;
    },
  };
}

export type Chain = ReturnType<typeof createChain>;
