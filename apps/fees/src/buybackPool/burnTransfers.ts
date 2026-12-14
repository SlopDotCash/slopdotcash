// spec/fees/buybackPool.md, "A quarter of all acquired SLOP is the contributor share, the treasury holds the rest, and no burn is decided or signed after the release that ends burns"
import { type TransferLog, tokenTransfers } from "../evm/abi.ts";

export interface Moved {
  readonly left: bigint;
  readonly burned: bigint;
}

const lower = (text: string) => text.toLowerCase();

/** @throws {never} */
export function burnTransfers(logs: readonly TransferLog[], token: string, wallet: string, dead: string): Moved {
  let left = 0n;
  let burned = 0n;
  for (const transfer of tokenTransfers(logs, token)) {
    const fromWallet = lower(transfer.from) === lower(wallet);
    const toWallet = lower(transfer.to) === lower(wallet);
    if (fromWallet && toWallet) continue;
    if (fromWallet) {
      left += transfer.value;
      if (lower(transfer.to) === lower(dead)) burned += transfer.value;
    } else if (toWallet) {
      left -= transfer.value;
      if (lower(transfer.from) === lower(dead)) burned -= transfer.value;
    }
  }
  return { left, burned };
}
