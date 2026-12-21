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
    if (lower(transfer.from) !== lower(wallet)) continue;
    if (lower(transfer.to) === lower(wallet) && lower(dead) !== lower(wallet)) continue;
    left += transfer.value;
    if (lower(transfer.to) === lower(dead)) burned += transfer.value;
  }
  return { left, burned };
}
