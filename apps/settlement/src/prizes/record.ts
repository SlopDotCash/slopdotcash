// spec/settlement/prizePots.md, "Story: Create a prize pot"; spec/settlement/prizePots.md, "Story: Sponsor picks name their source"
import { encodePacked, keccak256 } from "viem";
import type { EvmAddress } from "../chain/evm/abi.ts";

export type Hex = `0x${string}`;

export type PrizeDraft = {
  readonly title: string;
  readonly description: string;
  readonly repositories: readonly string[];
  readonly network: "base-mainnet" | "robinhood-mainnet";
  readonly rule: "split" | "picks";
  readonly statedAmount: string;
  readonly windowStart: number;
  readonly windowEnd: number;
  readonly payoutDays: number;
  readonly excludedLogins: readonly string[];
};

export const MIN_PAYOUT_DAYS = 14;
export const MAX_PAYOUT_DAYS = 90;
export const MIN_AMOUNT = 100_000_000n;
export const MAX_AMOUNT = 10_000_000_000_000n;
export const MAX_REPOSITORIES = 20;
export const MAX_EXCLUDED = 10;
export const TEAM_LOGINS = ["drew-dot-com", "lalalune"] as const;

const DAY = 86_400;
const repositoryName = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const login = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const control = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

function plain(text: string, min: number, max: number, lines: boolean): boolean {
  const length = text.trim().length;
  return length >= min && length <= max && !control.test(text) && (lines || !/[\r\n]/.test(text));
}

export function prizeDraftProblem(draft: PrizeDraft, now: number): string | null {
  if (!plain(draft.title, 4, 80, false)) return "title";
  if (!plain(draft.description, 20, 2000, true)) return "description";
  const names = draft.repositories.map((name) => name.toLowerCase());
  if (names.length < 1 || names.length > MAX_REPOSITORIES || names.some((name) => !repositoryName.test(name)) || new Set(names).size !== names.length) return "repositories";
  if (draft.network !== "base-mainnet" && draft.network !== "robinhood-mainnet") return "network";
  if (draft.rule !== "split" && draft.rule !== "picks") return "rule";
  if (!/^[1-9][0-9]*$/.test(draft.statedAmount) || BigInt(draft.statedAmount) < MIN_AMOUNT || BigInt(draft.statedAmount) > MAX_AMOUNT) return "amount";
  const { windowStart, windowEnd } = draft;
  if (!Number.isSafeInteger(windowStart) || !Number.isSafeInteger(windowEnd) || windowStart < now - DAY || windowEnd <= windowStart || windowEnd > windowStart + 366 * DAY) return "window";
  if (!Number.isInteger(draft.payoutDays) || draft.payoutDays < MIN_PAYOUT_DAYS || draft.payoutDays > MAX_PAYOUT_DAYS) return "payout_days";
  if (draft.excludedLogins.length > MAX_EXCLUDED || draft.excludedLogins.some((name) => !login.test(name))) return "excluded";
  return null;
}

export function payoutDeadlineOf(draft: PrizeDraft): number {
  return draft.windowEnd + draft.payoutDays * DAY;
}

export function prizeIdOf(recordId: string): Hex {
  return keccak256(encodePacked(["string", "string"], ["slop-prize-v1", recordId]));
}

export function pickSourceDigest(vault: EvmAddress, batch: number, actorId: bigint): Hex {
  return keccak256(encodePacked(["string", "address", "uint32", "uint64"], ["slop-prize-pick-v1", vault, batch, actorId]));
}
