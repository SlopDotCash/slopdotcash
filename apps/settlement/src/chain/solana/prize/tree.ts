// spec/contracts/solanaPrize.md, "Each stager writes its own list, and every staged entry has a positive actor and gross and a source above the one before"; spec/contracts/solanaPrize.md, "Anyone commits each entry of a committed list once, with its proof, and the award's clock is its list's commit time"
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";
import type { Address } from "@repo/platform/chain/solanaWire";
import { type Bytes32, U64_MAX, isZero } from "../../evm/abi.ts";
import { concat, u32le, utf8 } from "../bytes.ts";
import { keyBytes } from "../pda.ts";

export interface PrizeEntry {
  readonly actorId: bigint;
  readonly gross: bigint;
  readonly sourceDigest: Bytes32;
}

const MAX_PRIZE_ENTRIES = 500;

/** @throws {never} */
export function bytes32Bytes(value: Bytes32): Uint8Array {
  return hexToBytes(value.slice(2));
}

/** @throws {never} */
export function bytes32Of(bytes: Uint8Array): Bytes32 {
  return `0x${bytesToHex(bytes)}` as Bytes32;
}

/** @throws {RangeError} */
export function u64Bytes(value: bigint): Uint8Array {
  if (value < 0n || value > U64_MAX) throw new RangeError("Value out of range for u64");
  const bytes = new Uint8Array(8);
  new DataView(bytes.buffer).setBigUint64(0, value, true);
  return bytes;
}

/** @throws {RangeError} */
export function u32Bytes(value: number): Uint8Array {
  if (!Number.isSafeInteger(value) || value < 0 || value > 0xffffffff) throw new RangeError("Value out of range for u32");
  return u32le(value);
}

/** @throws {RangeError} */
export function prizeEntryBytes(entry: PrizeEntry): Uint8Array {
  return concat(u64Bytes(entry.actorId), u64Bytes(entry.gross), bytes32Bytes(entry.sourceDigest));
}

/** @throws {RangeError} */
export function prizeLeaf(entry: PrizeEntry): Bytes32 {
  return bytes32Of(sha256(concat(Uint8Array.of(0), prizeEntryBytes(entry))));
}

function node(left: Uint8Array, right: Uint8Array): Uint8Array {
  return sha256(concat(Uint8Array.of(1), left, right));
}

function levels(entries: ReadonlyArray<PrizeEntry>): ReadonlyArray<ReadonlyArray<Uint8Array>> {
  if (entries.length === 0 || entries.length > MAX_PRIZE_ENTRIES) throw new RangeError(`An award list holds 1 to ${MAX_PRIZE_ENTRIES} entries`);
  let previous = "";
  for (const entry of entries) {
    const source = entry.sourceDigest.toLowerCase();
    if (entry.actorId <= 0n || entry.gross <= 0n || isZero(entry.sourceDigest) || source <= previous)
      throw new RangeError("Every staged entry has a positive actor and gross and a source above the one before");
    previous = source;
  }
  const all = [entries.map((entry) => bytes32Bytes(prizeLeaf(entry)))];
  for (let level = all[0]; level.length > 1; level = all[all.length - 1])
    all.push(Array.from({ length: Math.ceil(level.length / 2) }, (_, at) => {
      const right = level[2 * at + 1];
      return right === undefined ? level[2 * at] : node(level[2 * at], right);
    }));
  return all;
}

/** @throws {RangeError} */
export function prizeRoot(entries: ReadonlyArray<PrizeEntry>): Bytes32 {
  const all = levels(entries);
  return bytes32Of(all[all.length - 1][0]);
}

/** @throws {RangeError} */
export function prizeFrontierRoot(frontier: ReadonlyArray<Bytes32>, count: number): Bytes32 | undefined {
  let root: Uint8Array | undefined;
  frontier.forEach((pending, level) => {
    if (Math.floor(count / 2 ** level) % 2 === 1) root = root === undefined ? bytes32Bytes(pending) : node(bytes32Bytes(pending), root);
  });
  return root === undefined ? undefined : bytes32Of(root);
}

/** @throws {RangeError} */
export function prizeProof(entries: ReadonlyArray<PrizeEntry>, index: number): ReadonlyArray<Bytes32> {
  if (!Number.isSafeInteger(index) || index < 0 || index >= entries.length) throw new RangeError("No entry at that index");
  const proof: Bytes32[] = [];
  let position = index;
  for (const level of levels(entries).slice(0, -1)) {
    const sibling = level[position % 2 === 1 ? position - 1 : position + 1];
    if (sibling !== undefined) proof.push(bytes32Of(sibling));
    position = Math.floor(position / 2);
  }
  return proof;
}

/** @throws {RangeError} */
export function splitSourceDigestSolana(prize: Address, actorId: bigint): Bytes32 {
  return bytes32Of(sha256(concat(utf8("slop-prize-split-v1"), keyBytes(prize), u64Bytes(actorId))));
}

/** @throws {RangeError} */
export function pickSourceDigestSolana(prize: Address, batch: number, actorId: bigint): Bytes32 {
  const order = new Uint8Array(4);
  new DataView(order.buffer).setUint32(0, batch);
  const digest = sha256(concat(utf8("slop-prize-pick-v1"), keyBytes(prize), u32Bytes(batch), u64Bytes(actorId)));
  return bytes32Of(concat(order, digest.slice(0, 28)));
}
