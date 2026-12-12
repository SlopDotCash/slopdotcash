// spec/contracts/solanaPrize.md, "The signer becomes the owner of a prize over an allowed mint whose window ends in the future and whose payout deadline falls 14 to 90 days after it"; spec/contracts/solanaPrize.md, "Each stager writes its own list, and every staged entry has a positive actor and gross and a source above the one before"
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { type Address, type ProgramAddress, findPda } from "@repo/platform/chain/solanaWire";
import type { Bytes32 } from "../../evm/abi.ts";
import { concat, utf8 } from "../bytes.ts";
import { keyBytes, programDataAddress } from "../pda.ts";
import { bytes32Bytes, u32Bytes, u64Bytes } from "./tree.ts";

export interface PrizeAddresses {
  readonly program: Address;
  /** @throws {never} */
  config(): Address;
  /** @throws {never} */
  allowedMint(mint: Address): Address;
  /** @throws {never} */
  prize(owner: Address, prizeId: Bytes32): Address;
  /** @throws {never} */
  vault(prize: Address): Address;
  /** @throws {never} */
  staging(prize: Address, stager: Address): Address;
  /** @throws {never} */
  split(prize: Address): Address;
  /** @throws {RangeError} */
  batch(prize: Address, batch: number): Address;
  /** @throws {never} */
  award(prize: Address, source: Bytes32): Address;
  /** @throws {RangeError} */
  binding(prize: Address, actorId: bigint): Address;
  /** @throws {never} */
  programData(): Address;
}

/** @throws {never} */
export function prizeAddresses(programId: Address): PrizeAddresses {
  const derive = (...seeds: ReadonlyArray<Uint8Array>) => (findPda(seeds, programId) as ProgramAddress).address;
  return {
    program: programId,
    config: () => derive(utf8("config")),
    allowedMint: (mint) => derive(utf8("mint"), keyBytes(mint)),
    prize: (owner, prizeId) => derive(utf8("prize"), keyBytes(owner), bytes32Bytes(prizeId)),
    vault: (prize) => derive(utf8("vault"), keyBytes(prize)),
    staging: (prize, stager) => derive(utf8("staging"), keyBytes(prize), keyBytes(stager)),
    split: (prize) => derive(utf8("split"), keyBytes(prize)),
    batch: (prize, batch) => derive(utf8("batch"), keyBytes(prize), u32Bytes(batch)),
    award: (prize, source) => derive(utf8("award"), keyBytes(prize), bytes32Bytes(source)),
    binding: (prize, actorId) => derive(utf8("binding"), keyBytes(prize), u64Bytes(actorId)),
    programData: () => programDataAddress(programId),
  };
}

/** @throws {never} */
export function prizeAwardObligationId(prize: Address, source: Bytes32): string {
  return bytesToHex(sha256(concat(utf8("slop-prize-award"), keyBytes(prize), bytes32Bytes(source))));
}
