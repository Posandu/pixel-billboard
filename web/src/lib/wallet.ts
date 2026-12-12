import {
  BaseError,
  ContractFunctionRevertedError,
  UserRejectedRequestError,
  createWalletClient,
  custom,
  formatUnits,
  numberToHex,
  type Address,
  type Hex,
} from "viem";
import { chain, config } from "../config";
import { billboardAbi, erc20Abi } from "./abi";
import { publicClient } from "./chain";

function provider() {
  if (!window.ethereum) throw new Error("No wallet found. Install Rabby or MetaMask.");
  return window.ethereum;
}

const wallet = () => createWalletClient({ chain, transport: custom(provider()) });

/** Ask for an account and make sure the wallet is on our chain (adding it if needed). */
export async function connect(): Promise<Address> {
  const [account] = await wallet().requestAddresses();
  await ensureChain();
  return account;
}

export async function connectedAccount(): Promise<Address | null> {
  if (!window.ethereum) return null;
  const [account] = await wallet().getAddresses();
  return account ?? null;
}

async function ensureChain() {
  const current = await wallet().getChainId();
  if (current === config.chainId) return;
  try {
    await provider().request({ method: "wallet_switchEthereumChain", params: [{ chainId: numberToHex(config.chainId) }] });
  } catch (e) {
    if ((e as { code?: number }).code !== 4902) throw e;
    await provider().request({
      method: "wallet_addEthereumChain",
      params: [
        {
          chainId: numberToHex(config.chainId),
          chainName: config.chainName,
          nativeCurrency: chain.nativeCurrency,
          rpcUrls: [config.rpcUrl],
          blockExplorerUrls: config.explorer ? [config.explorer] : undefined,
        },
      ],
    });
  }
}

export async function usdcBalance(account: Address): Promise<bigint> {
  return publicClient.readContract({ address: config.usdc, abi: erc20Abi, functionName: "balanceOf", args: [account] });
}

export type Step = "upload" | "approve" | "bid" | "confirm";

/** Approve (only if the allowance is short), then bid. Simulates first so reverts show up before signing. */
export async function placeBid(account: Address, amount: bigint, sha256Hash: Hex, onStep: (s: Step) => void) {
  await ensureChain();
  const w = wallet();

  const allowance = await publicClient.readContract({
    address: config.usdc,
    abi: erc20Abi,
    functionName: "allowance",
    args: [account, config.contract],
  });
  if (allowance < amount) {
    onStep("approve");
    const hash = await w.writeContract({ account, address: config.usdc, abi: erc20Abi, functionName: "approve", args: [config.contract, amount] });
    await publicClient.waitForTransactionReceipt({ hash });
  }

  onStep("bid");
  const { request } = await publicClient.simulateContract({
    account,
    address: config.contract,
    abi: billboardAbi,
    functionName: "bid",
    args: [amount, sha256Hash],
  });
  const hash = await w.writeContract(request);
  onStep("confirm");
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error("The bid transaction reverted.");
  return hash;
}

/** Turn wallet/contract errors into something a person can act on. */
export function explain(e: unknown): string {
  if (e instanceof BaseError) {
    if (e.walk((x) => x instanceof UserRejectedRequestError)) return "You cancelled it in your wallet.";
    const revert = e.walk((x) => x instanceof ContractFunctionRevertedError) as ContractFunctionRevertedError | null;
    if (revert?.data?.errorName === "Locked") {
      return "Someone just bid. The screen is locked for a few seconds; try again in a moment.";
    }
    if (revert?.data?.errorName === "BidTooLow") {
      const min = revert.data.args?.[0] as bigint;
      return `Someone outbid that. The minimum is now ${formatUnits(min, 6)} USDC.`;
    }
    if (/insufficient|exceeds balance/i.test(e.message)) return "Not enough USDC in this wallet.";
    return e.shortMessage;
  }
  return (e as Error)?.message ?? String(e);
}
