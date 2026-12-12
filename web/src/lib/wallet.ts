import {
  BaseError,
  ContractFunctionRevertedError,
  UserRejectedRequestError,
  createWalletClient,
  custom,
  numberToHex,
  type Address,
  type Hex,
} from "viem";
import { chain, config } from "../config";
import { billboardAbi, erc20Abi } from "./abi";
import { publicClient } from "./chain";
import { usdc as formatUsdc } from "./format";

export type Step = "upload" | "approve" | "bid" | "confirm";

const usdc = { address: config.usdc, abi: erc20Abi } as const;
const board = { address: config.contract, abi: billboardAbi } as const;

function provider() {
  if (!window.ethereum) throw new Error("No wallet found. Install Rabby or MetaMask.");
  return window.ethereum;
}

const walletClient = () => createWalletClient({ chain, transport: custom(provider()) });

async function ensureChain() {
  if ((await walletClient().getChainId()) === config.chainId) return;
  const chainId = numberToHex(config.chainId);
  try {
    await provider().request({ method: "wallet_switchEthereumChain", params: [{ chainId }] });
  } catch (e) {
    if ((e as { code?: number }).code !== 4902) throw e; // 4902 = wallet doesn't know this chain yet
    await provider().request({
      method: "wallet_addEthereumChain",
      params: [{
        chainId,
        chainName: config.chainName,
        nativeCurrency: chain.nativeCurrency,
        rpcUrls: [config.rpcUrl],
        blockExplorerUrls: config.explorer ? [config.explorer] : undefined,
      }],
    });
  }
}

export async function connect(): Promise<Address> {
  const [account] = await walletClient().requestAddresses();
  await ensureChain();
  return account;
}

export async function connectedAccount(): Promise<Address | null> {
  if (!window.ethereum) return null;
  const [account] = await walletClient().getAddresses();
  return account ?? null;
}

export const usdcBalance = (account: Address) => publicClient.readContract({ ...usdc, functionName: "balanceOf", args: [account] });

/** Approves only if the allowance is short, and simulates the bid so reverts surface before signing. */
export async function placeBid(account: Address, amount: bigint, sha256Hash: Hex, onStep: (step: Step) => void) {
  await ensureChain();
  const wallet = walletClient();

  const allowance = await publicClient.readContract({ ...usdc, functionName: "allowance", args: [account, config.contract] });
  if (allowance < amount) {
    onStep("approve");
    const hash = await wallet.writeContract({ ...usdc, account, functionName: "approve", args: [config.contract, amount] });
    await publicClient.waitForTransactionReceipt({ hash });
  }

  onStep("bid");
  const { request } = await publicClient.simulateContract({ ...board, account, functionName: "bid", args: [amount, sha256Hash] });
  const hash = await wallet.writeContract(request);
  onStep("confirm");
  const { status } = await publicClient.waitForTransactionReceipt({ hash });
  if (status !== "success") throw new Error("The bid transaction reverted.");
}

export function explain(e: unknown): string {
  if (!(e instanceof BaseError)) return (e as Error)?.message ?? String(e);
  if (e.walk((x) => x instanceof UserRejectedRequestError)) return "You cancelled it in your wallet.";

  const revert = e.walk((x) => x instanceof ContractFunctionRevertedError) as ContractFunctionRevertedError | null;
  switch (revert?.data?.errorName) {
    case "Locked":
      return "Someone just bid. The screen is locked for a few seconds; try again in a moment.";
    case "BidTooLow":
      return `Someone outbid that. The minimum is now ${formatUsdc(revert.data!.args![0] as bigint)} USDC.`;
  }
  if (/insufficient|exceeds balance/i.test(e.message)) return "Not enough USDC in this wallet.";
  return e.shortMessage;
}
