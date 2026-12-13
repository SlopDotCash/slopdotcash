// spec/settlement/prizePots.md, "At most the 500 highest weights share the free balance"; spec/settlement/prizePots.md, "A window's weight sums the monthly weights of each project and month it touches"
import type { Address } from "@repo/platform/chain/solanaWire";
import type { EvmAddress } from "../chain/evm/abi.ts";
import { prizeChunks } from "../chain/evm/prizeTypedData.ts";
import { allocateAmounts } from "../../gen/settlement__allocation.ts";
import { kept } from "../../gen/settlement__prizePots.ts";
import { fromAmount, toAmount } from "../kernels/amounts.ts";
import { splitSourceDigestSolana } from "../chain/solana/prize/tree.ts";
import { splitSourceDigest } from "./record.ts";

export type SplitVault = { readonly network: "base-mainnet" | "robinhood-mainnet"; readonly vault: EvmAddress } | { readonly network: "solana-mainnet"; readonly vault: Address };

export interface SplitWeight {
  readonly githubId: string;
  readonly login: string;
  readonly points: number;
}

export interface SplitEntry {
  readonly actorId: string;
  readonly login: string;
  readonly gross: string;
  readonly sourceDigest: string;
}

export interface SplitList {
  readonly entries: ReadonlyArray<SplitEntry>;
  readonly total: bigint;
  readonly cut: number;
}

/** @throws {never} */
export function rankedWeights(weights: ReadonlyArray<SplitWeight>, excluded: ReadonlySet<string>): ReadonlyArray<SplitWeight> {
  const eligible = weights.filter((weight) => weight.points > 0 && Number.isSafeInteger(weight.points) && /^[1-9][0-9]{0,19}$/u.test(weight.githubId) && Number.isSafeInteger(Number(weight.githubId)) && !excluded.has(weight.githubId));
  // One account has one award per pot (spec/settlement/prizePots.md): two
  // weight rows naming the same account must merge into one ranked weight
  // before allocation, or the account is paid twice under one source
  // digest. Points sum, so the account keeps its total weight; the first
  // login seen names it.
  const byAccount = new Map<string, SplitWeight>();
  for (const weight of eligible) {
    const prior = byAccount.get(weight.githubId);
    byAccount.set(weight.githubId, prior === undefined ? weight : { ...prior, points: prior.points + weight.points });
  }
  return [...byAccount.values()]
    .filter((weight) => Number.isSafeInteger(weight.points))
    .sort((left, right) => right.points - left.points || (BigInt(left.githubId) < BigInt(right.githubId) ? -1 : BigInt(left.githubId) > BigInt(right.githubId) ? 1 : 0));
}

/** @throws {RangeError} */
export function splitList(at: SplitVault, freeBalance: bigint, weights: ReadonlyArray<SplitWeight>, excluded: ReadonlySet<string>): SplitList | undefined {
  const ranked = rankedWeights(weights, excluded);
  const keep = ranked.slice(0, kept(ranked.length));
  if (keep.length === 0 || freeBalance <= 0n) return undefined;
  const logins = new Map(keep.map((weight) => [Number(weight.githubId), weight.login]));
  const shares = allocateAmounts(toAmount(freeBalance), keep.map((weight) => ({ actor: Number(weight.githubId), weight: toAmount(BigInt(weight.points)) })));
  const awards = shares
    .map((share) => ({ actorId: BigInt(share.actor), gross: fromAmount(share.amount), login: logins.get(share.actor) ?? "" }))
    .filter((award) => award.gross > 0n)
    .map((award) => ({ ...award, sourceDigest: (at.network === "solana-mainnet" ? splitSourceDigestSolana(at.vault, award.actorId) : splitSourceDigest(at.vault, award.actorId)).toLowerCase() as `0x${string}` }));
  if (awards.length === 0) return undefined;
  const ordered = at.network === "solana-mainnet" ? [...awards].sort((left, right) => (left.sourceDigest < right.sourceDigest ? -1 : left.sourceDigest > right.sourceDigest ? 1 : 0)) : prizeChunks(awards).flat();
  const byDigest = new Map(awards.map((award) => [award.sourceDigest, award.login]));
  const entries = ordered.map((award) => ({ actorId: award.actorId.toString(), login: byDigest.get(award.sourceDigest.toLowerCase() as `0x${string}`) ?? "", gross: award.gross.toString(), sourceDigest: award.sourceDigest.toLowerCase() }));
  return { entries, total: ordered.reduce((sum, award) => sum + award.gross, 0n), cut: ranked.length - keep.length };
}

/** @throws {never} */
export function estimateShare(statedAmount: string, points: number, total: number): string {
  if (!/^[0-9]+$/u.test(statedAmount) || total <= 0 || points <= 0 || !Number.isSafeInteger(points) || !Number.isSafeInteger(total)) return "0";
  return ((BigInt(statedAmount) * BigInt(points)) / BigInt(total)).toString();
}

/** @throws {never} */
export function proposedOrder<T extends { readonly login: string; readonly amount: string }>(entries: ReadonlyArray<T>): T[] {
  const whole = (text: string) => (/^[0-9]+$/u.test(text) ? BigInt(text) : 0n);
  return [...entries].sort((left, right) => {
    const a = whole(left.amount);
    const b = whole(right.amount);
    return a > b ? -1 : a < b ? 1 : left.login.localeCompare(right.login);
  });
}
