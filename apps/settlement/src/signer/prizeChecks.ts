// spec/settlement/prizeSigner.md, "Only the live split signer signs, and never with the identity authority's key"; spec/settlement/prizeSigner.md, "A list is signed only after the window ends, for the next round or batch, while the contract can still take it"; spec/settlement/prizeSigner.md, "Every entry names a positive actor and amount, no team or excluded account and no used source, within the free balance"
import { type Bytes32, type EvmAddress, type Hex, U64_MAX, U128_MAX, evmAddress } from "../chain/evm/abi.ts";
import { type PrizeListPlan, type PrizeSplitState, parsedAwards, parsedJson, prizeListPlan, wholeAmount } from "../chain/evm/prizeState.ts";
import { PRIZE_CHUNK_MAX, type PrizeAward } from "../chain/evm/prizeTypedData.ts";
import { secp256k1 } from "@noble/curves/secp256k1.js";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";
import { keccak256 } from "viem";
import { TEAM_GITHUB_IDS } from "@repo/platform/team";
import { trimmedCharacters } from "../prizes/record.ts";

export const SPLIT_REVIEW_SECONDS = 72n * 3600n;
export const SPLIT_MARGIN_SECONDS = 24n * 3600n;
export const BACKSTOP_SECONDS = 90n * 86400n;
export const REASON_MIN = 20;
export const REASON_MAX = 500;
const reasonLengthOk = (length: number): boolean => length >= REASON_MIN && length <= REASON_MAX;

export type PrizeRefusal =
  | "signer_not_split_signer"
  | "wrong_kind"
  | "wrong_round"
  | "split_committed"
  | "too_close_to_backstop"
  | "wrong_batch"
  | "past_deadline"
  | "reason_missing"
  | "too_many"
  | "bad_entries"
  | "excluded_actor"
  | "source_used"
  | "over_balance"
  | "already_signed";

export interface PrizeListRow {
  readonly kind: "split" | "picks";
  readonly sequence: number;
  readonly entries: string;
  readonly excludedActorIds: string;
  readonly total: string;
  readonly count: number;
}

export interface PrizeVaultView {
  readonly chainId: bigint;
  readonly vault: EvmAddress;
  readonly rule: "split" | "picks";
  readonly windowEnd: bigint;
  readonly payoutDeadline: bigint;
  readonly finalizedTime: bigint;
  readonly now: bigint;
  readonly split: PrizeSplitState | undefined;
  readonly picksBatches: number | undefined;
  readonly freeBalance: bigint;
}

export type PrizeTimingView = Pick<PrizeVaultView, "rule" | "windowEnd" | "payoutDeadline" | "finalizedTime" | "now" | "split" | "picksBatches">;

export type PrizePrecheck = { readonly kind: "wait" } | { readonly kind: "refused"; readonly reason: PrizeRefusal } | { readonly kind: "entries"; readonly awards: ReadonlyArray<PrizeAward>; readonly excluded: ReadonlyArray<bigint> };

export type PrizeDecision = { readonly kind: "refused"; readonly reason: PrizeRefusal } | { readonly kind: "sign"; readonly plan: PrizeListPlan };

const canonicalKind = (kind: string): string => kind.trim().toLowerCase().replaceAll(/[\s_-]+/gu, "-");

export const refused = (reason: PrizeRefusal) => ({ kind: "refused", reason }) as const;
const wait = { kind: "wait" } as const;

/** @throws {never} */
function excludedIds(text: string): ReadonlyArray<bigint> | undefined {
  const ids = parsedJson(text);
  if (!Array.isArray(ids)) return undefined;
  const excluded: bigint[] = [];
  for (const id of ids) {
    const parsed = wholeAmount(id, U64_MAX);
    if (parsed === undefined) return undefined;
    excluded.push(parsed);
  }
  return excluded;
}

/** @throws {never} */
function splitTiming(row: PrizeListRow, view: PrizeTimingView): PrizeRefusal | "wait" | undefined {
  const split = view.split;
  if (split === undefined || row.sequence <= split.round) return "wrong_round";
  if (row.sequence > split.round + 1) return "wait";
  if (split.round !== 0) {
    if (split.committed || split.committedChunks !== 0) return "split_committed";
    if (!split.objected && !split.voided) return "wait";
  }
  if (view.now + SPLIT_REVIEW_SECONDS + SPLIT_MARGIN_SECONDS >= view.windowEnd + BACKSTOP_SECONDS) return "too_close_to_backstop";
  return undefined;
}

/** @throws {never} */
function picksTiming(row: PrizeListRow, view: PrizeTimingView): PrizeRefusal | "wait" | undefined {
  if (view.picksBatches === undefined || row.sequence <= view.picksBatches) return "wrong_batch";
  if (row.sequence > view.picksBatches + 1) return "wait";
  if (view.now >= view.payoutDeadline) return "past_deadline";
  return undefined;
}

/** @throws {never} */
export function prizePrecheck(row: PrizeListRow, view: PrizeTimingView): PrizePrecheck {
  const kind = canonicalKind(row.kind);
  if (kind !== canonicalKind(view.rule)) return refused("wrong_kind");
  if (view.finalizedTime < view.windowEnd) return wait;
  const timing = kind === "split" ? splitTiming(row, view) : picksTiming(row, view);
  if (timing === "wait") return wait;
  if (timing !== undefined) return refused(timing);
  const parsed = parsedAwards(row.entries);
  const excluded = excludedIds(row.excludedActorIds);
  if (parsed === undefined || excluded === undefined) return refused("bad_entries");
  if (kind === "picks") {
    if (parsed.reasons.some((reason) => reason === undefined || !reasonLengthOk(trimmedCharacters(reason)))) return refused("reason_missing");
    if (parsed.awards.length > PRIZE_CHUNK_MAX) return refused("too_many");
  }
  return { kind: "entries", awards: parsed.awards, excluded };
}

/** @throws {never} */
export function prizeDecision(row: PrizeListRow, view: PrizeVaultView, awards: ReadonlyArray<PrizeAward>, excluded: ReadonlyArray<bigint>, consumed: ReadonlySet<Bytes32>): PrizeDecision {
  const barred = new Set([...TEAM_GITHUB_IDS.map((id) => wholeAmount(id, U64_MAX)), ...excluded]);
  if (awards.some((award) => barred.has(award.actorId))) return refused("excluded_actor");
  if (awards.some((award) => consumed.has(award.sourceDigest.toLowerCase() as Bytes32))) return refused("source_used");
  const plan = prizeListPlan(view.chainId, view.vault, canonicalKind(row.kind) as PrizeListRow["kind"], row.sequence, awards);
  if (plan === undefined || wholeAmount(row.total, U128_MAX) !== plan.total || row.count !== plan.count) return refused("bad_entries");
  if (plan.total > view.freeBalance) return refused("over_balance");
  return { kind: "sign", plan };
}

/** @throws {never} */
export function signerAddress(privateKey: string): EvmAddress | undefined {
  try {
    if (!/^0x[0-9a-fA-F]{64}$/u.test(privateKey)) return undefined;
    const point = secp256k1.getPublicKey(hexToBytes(privateKey.slice(2)), false);
    return evmAddress(`0x${keccak256(point.slice(1)).slice(-40)}`);
  } catch {
    return undefined;
  }
}

/** @throws {never} */
export function prizeAttestation(digest: Hex, privateKey: string): Hex | undefined {
  try {
    if (!/^0x[0-9a-fA-F]{64}$/u.test(privateKey) || !/^0x[0-9a-fA-F]{64}$/u.test(digest)) return undefined;
    const signature = secp256k1.sign(hexToBytes(digest.slice(2)), hexToBytes(privateKey.slice(2)), { prehash: false, lowS: true, format: "recovered" });
    const recovery = signature[0];
    if (recovery !== 0 && recovery !== 1) return undefined;
    return `0x${bytesToHex(signature.slice(1, 65))}${(27 + recovery).toString(16)}`;
  } catch {
    return undefined;
  }
}
