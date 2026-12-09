import { hashTypedData } from "viem";
import type { EvmAddress, Hex } from "../../../src/chain/evm/abi.ts";
import { type PrizeAward, type PrizeBinding, type PrizePicks, type PrizeSplit, prizeAwardRoot, prizeBindingTypedData, prizeChunks, prizePicksDigest, prizeSplitDigest, prizeSplitRoot } from "../../../src/chain/evm/prizeTypedData.ts";
import { word } from "./deploy.ts";

/** @throws {never} */
export const prizeEntries = (count: number, from = 0x100): PrizeAward[] => Array.from({ length: count }, (_, index) => ({ actorId: BigInt(index + 1), gross: BigInt(1_000 + index), sourceDigest: word(BigInt(from + index)) }));

/** @throws {never} */
export const rootOf = (list: PrizeAward[]): Hex => prizeAwardRoot(list);
/** @throws {never} */
export const splitDigestOf = (chainId: bigint, vault: EvmAddress, split: PrizeSplit): Hex => prizeSplitDigest(chainId, vault, split);
/** @throws {never} */
export const picksDigestOf = (chainId: bigint, vault: EvmAddress, picks: PrizePicks): Hex => prizePicksDigest(chainId, vault, picks);
/** @throws {never} */
export const bindingDigestOf = (chainId: bigint, vault: EvmAddress, binding: PrizeBinding): Hex => hashTypedData(prizeBindingTypedData(chainId, vault, binding));
/** @throws {never} */
export const chunksOf = (list: PrizeAward[]): PrizeAward[][] => prizeChunks(list);
/** @throws {never} */
export const splitRootOf = (chunks: ReadonlyArray<ReadonlyArray<PrizeAward>>): Hex => prizeSplitRoot(chunks);

/** @throws {never} */
export function refuses(run: () => unknown): boolean {
  try {
    run();
    return false;
  } catch {
    return true;
  }
}

export interface ListEntry {
  readonly actorId: string;
  readonly gross: string;
  readonly sourceDigest: string;
  readonly reason?: string;
}

/** @throws {never} */
export function listTotal(entries: ReadonlyArray<ListEntry>): string {
  try {
    return entries.reduce((sum, item) => sum + BigInt(item.gross), 0n).toString();
  } catch {
    return "0";
  }
}

/** @throws {never} */
export function listEntries(count: number, firstActor: number, firstSource: number, reason: string): ReadonlyArray<ListEntry> {
  return Array.from({ length: count }, (_, index) => ({ actorId: String(firstActor + index), gross: "10", sourceDigest: word(BigInt(firstSource + index)), reason }));
}

/** @throws {never} */
export function publishedAwards(body: unknown): ReadonlyArray<ReadonlyArray<PrizeAward>> {
  try {
    const chunks = (body as { readonly chunks: ReadonlyArray<ReadonlyArray<{ readonly actorId: string; readonly gross: string; readonly sourceDigest: Hex }>> }).chunks;
    return chunks.map((chunk) => chunk.map((award) => ({ actorId: BigInt(award.actorId), gross: BigInt(award.gross), sourceDigest: award.sourceDigest })));
  } catch {
    return [];
  }
}
