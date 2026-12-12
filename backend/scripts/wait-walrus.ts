// Waits (up to 45 min) for Walrus testnet to finish an epoch change, during which writes fail.
import { SuiGrpcClient } from "@mysten/sui/grpc";
import { WalrusClient } from "@mysten/walrus";

const suiClient = new SuiGrpcClient({ network: "testnet", baseUrl: "https://fullnode.testnet.sui.io:443" });
const deadline = Date.now() + 45 * 60_000;
for (;;) {
  const walrus = new WalrusClient({ network: "testnet", suiClient: suiClient as never });
  const { epoch, epoch_state } = (await walrus.stakingState()) as { epoch: number; epoch_state: { $kind: string } };
  console.log(new Date().toISOString(), "epoch", epoch, epoch_state.$kind);
  if (epoch_state.$kind !== "EpochChangeSync") process.exit(0);
  if (Date.now() > deadline) process.exit(1);
  await Bun.sleep(60_000);
}
