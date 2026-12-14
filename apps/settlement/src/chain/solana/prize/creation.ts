// spec/settlement/prizePots.md, "Registration reads the creation at a finalized block and clears a mismatch back to draft"
import type { Address, FetchedTransaction } from "@repo/platform/chain/solanaWire";
import type { Bytes32 } from "../../evm/abi.ts";
import { readI64, readU64, sameBytes } from "../bytes.ts";
import { anchorDiscriminator } from "../instructions.ts";
import { resolveInstruction, resolvedKeys } from "../transactions.ts";
import type { PrizeAddresses } from "./addresses.ts";
import { bytes32Of } from "./tree.ts";

export interface PrizeCreation {
  readonly owner: Address;
  readonly signed: boolean;
  readonly mint: Address;
  readonly prize: Address;
  readonly prizeId: Bytes32;
  readonly windowStart: bigint;
  readonly windowEnd: bigint;
  readonly payoutDeadline: bigint;
  readonly rule: "split" | "picks";
  readonly statedAmount: bigint;
}

const CREATE_PRIZE = anchorDiscriminator("create_prize");
const CREATE_PRIZE_BYTES = 8 + 32 + 8 * 3 + 1 + 8;

/** @throws {never} */
export function prizeCreationsIn(fetched: FetchedTransaction, at: PrizeAddresses): ReadonlyArray<PrizeCreation> {
  const message = fetched.transaction.message;
  const keys = resolvedKeys(message, { writable: fetched.meta.loadedWritable, readonly: fetched.meta.loadedReadonly });
  const signers = message.accountKeys.slice(0, message.header.requiredSignatures);
  const found: PrizeCreation[] = [];
  for (const compiled of message.instructions) {
    const resolved = resolveInstruction(compiled, keys);
    if (resolved === undefined || resolved.program !== at.program) continue;
    const data = resolved.data;
    if (data.length !== CREATE_PRIZE_BYTES || !sameBytes(data.subarray(0, 8), CREATE_PRIZE)) continue;
    const [owner, , , mint, prize] = resolved.accounts;
    const rule = data[64];
    const windowStart = readI64(data, 40);
    const windowEnd = readI64(data, 48);
    const payoutDeadline = readI64(data, 56);
    const statedAmount = readU64(data, 65);
    if (owner === undefined || mint === undefined || prize === undefined || (rule !== 0 && rule !== 1)) continue;
    if (windowStart < 0n || windowEnd <= windowStart || payoutDeadline - windowEnd < 14n * 86_400n || payoutDeadline - windowEnd > 90n * 86_400n || statedAmount === 0n) continue;
    found.push({
      owner,
      signed: signers.includes(owner),
      mint,
      prize,
      prizeId: bytes32Of(data.slice(8, 40)),
      windowStart,
      windowEnd,
      payoutDeadline,
      rule: rule === 0 ? "split" : "picks",
      statedAmount,
    });
  }
  return found;
}
