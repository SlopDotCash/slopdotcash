// spec/contracts/solanaPrize.md, "Anyone proposes its own staged list, with the split signer's attestation, as the split once the window has ended and at least 72 hours before the backstop"; spec/contracts/solanaPrize.md, "The owner commits attested picks from its own staged list between the window end and the payout deadline, and the batch reserves its total at once"
import type { Address } from "@repo/platform/chain/solanaWire";
import type { Bytes32 } from "../../evm/abi.ts";
import { concat, utf8 } from "../bytes.ts";
import { keyBytes } from "../pda.ts";
import { bytes32Bytes, u32Bytes, u64Bytes } from "./tree.ts";

export interface PrizeListAttestation {
  readonly programId: Address;
  readonly prize: Address;
  readonly networkDomain: Bytes32;
  readonly root: Bytes32;
  readonly total: bigint;
  readonly count: number;
}

function attested(prefix: string, fields: PrizeListAttestation, number: number): Uint8Array {
  return concat(utf8(prefix), keyBytes(fields.programId), keyBytes(fields.prize), bytes32Bytes(fields.networkDomain), bytes32Bytes(fields.root), u64Bytes(fields.total), u32Bytes(fields.count), u32Bytes(number));
}

/** @throws {RangeError} */
export function prizeSplitMessage(fields: PrizeListAttestation & { readonly round: number }): Uint8Array {
  return attested("slop-prize-split-v1", fields, fields.round);
}

/** @throws {RangeError} */
export function prizePicksMessage(fields: PrizeListAttestation & { readonly batch: number }): Uint8Array {
  return attested("slop-prize-picks-v1", fields, fields.batch);
}
