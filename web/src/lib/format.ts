export const usdc = (amount: bigint) => (Number(amount) / 1e6).toFixed(2);
export const short = (address: string) => `${address.slice(0, 6)}…${address.slice(-4)}`;
