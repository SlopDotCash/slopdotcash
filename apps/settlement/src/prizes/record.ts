// spec/settlement/prizePots.md, "Story: Create a prize pot"; spec/settlement/prizePots.md, "Story: Sponsor picks name their source"; spec/settlement/prizePots.md, "At most the 500 highest weights share the free balance"
import { encodePacked, keccak256 } from "viem";
import type { EvmAddress } from "../chain/evm/abi.ts";
import { anySplitWindowDays, maxSplitWindowDays, minSplitPayoutDays, payoutDaysOkFor, splitWindowOk } from "../../gen/settlement__prizePots.ts";
import { prizeTokenOf, wholePrizeTokens } from "../kernels/prizeTokens.ts";

export type Hex = `0x${string}`;

export type PrizeNetwork = "base-mainnet" | "robinhood-mainnet" | "solana-mainnet";

export const PRIZE_NETWORKS: ReadonlyArray<PrizeNetwork> = ["base-mainnet", "robinhood-mainnet", "solana-mainnet"];

export type PrizeDraft = {
  readonly title: string;
  readonly description: string;
  readonly repositories: readonly string[];
  readonly network: PrizeNetwork;
  readonly rule: "split" | "picks";
  readonly token: string;
  readonly statedAmount: string;
  readonly windowStart: number;
  readonly windowEnd: number;
  readonly payoutDays: number;
  readonly excludedLogins: readonly string[];
};

export const MIN_PAYOUT_DAYS = 14;
export const MAX_PAYOUT_DAYS = 90;
export const MAX_SPLIT_WINDOW_DAYS = maxSplitWindowDays;
export const ANY_SPLIT_WINDOW_DAYS = anySplitWindowDays;
export const MIN_SPLIT_PAYOUT_DAYS = minSplitPayoutDays;

/** @throws {never} */
export function endsOnMonthStart(windowEndSeconds: number): boolean {
  const end = new Date(windowEndSeconds * 1000);
  return Number.isFinite(end.getTime()) && end.getUTCDate() === 1 && windowEndSeconds % 86400 === 0;
}

/** @throws {never} */
export function splitWindowDaysLimit(windowEndSeconds: number): number {
  return endsOnMonthStart(windowEndSeconds) ? MAX_SPLIT_WINDOW_DAYS : ANY_SPLIT_WINDOW_DAYS;
}

/** @throws {never} */
export function minPayoutDaysOf(rule: "split" | "picks"): number {
  return rule === "split" ? MIN_SPLIT_PAYOUT_DAYS : MIN_PAYOUT_DAYS;
}
export const MIN_WHOLE_AMOUNT = 100n;
export const MAX_WHOLE_AMOUNT = 10_000_000n;
export const MAX_REPOSITORIES = 20;
export const MAX_EXCLUDED = 10;

const DAY = 86_400;
const repositoryName = /^[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*\/[A-Za-z0-9_.-]+$/;
function validRepositoryName(name: string): boolean {
  const [owner = "", repository = ""] = name.split("/");
  return repositoryName.test(name) && owner.length <= 39 && repository.length <= 100 && repository !== "." && repository !== "..";
}
const login = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
function hasControl(text: string): boolean {
  for (const character of text) {
    const code = character.charCodeAt(0);
    if ((code < 32 && code !== 9 && code !== 10 && code !== 13) || code === 127) return true;
  }
  return false;
}

/** @throws {never} */
export function trimmedCharacters(text: string): number {
  return Array.from(text.trim()).length;
}

function plain(text: string, min: number, max: number, lines: boolean): boolean {
  const length = trimmedCharacters(text);
  return length >= min && length <= max && !hasControl(text) && (lines || !/[\r\n]/.test(text));
}

export const PICKS_MAX = 50;

/** @throws {never} */
export function pickReasonOk(reason: string): boolean {
  return plain(reason, 20, 500, false);
}

/** @throws {never} */
export function isGitHubLogin(name: string): boolean {
  return login.test(name);
}

/** @throws {never} */
export function prizeDraftProblem(draft: PrizeDraft, now: number, eventWindow = false): string | null {
  if (!plain(draft.title, 4, 80, false)) return "title";
  if (!plain(draft.description, 20, 2000, true)) return "description";
  const names = draft.repositories.map((name) => name.toLowerCase());
  if (names.length < 1 || names.length > MAX_REPOSITORIES || names.some((name) => !validRepositoryName(name)) || new Set(names).size !== names.length) return "repositories";
  if (!PRIZE_NETWORKS.includes(draft.network)) return "network";
  if (draft.rule !== "split" && draft.rule !== "picks") return "rule";
  const token = prizeTokenOf(draft.network, draft.token);
  if (token === undefined || token.address !== draft.token) return "token";
  if (!/^[1-9][0-9]*$/.test(draft.statedAmount) || BigInt(draft.statedAmount) < wholePrizeTokens(MIN_WHOLE_AMOUNT, token.decimals) || BigInt(draft.statedAmount) > wholePrizeTokens(MAX_WHOLE_AMOUNT, token.decimals)) return "amount";
  const { windowStart, windowEnd } = draft;
  if (!Number.isSafeInteger(windowStart) || !Number.isSafeInteger(windowEnd) || windowStart < now - DAY || windowEnd <= windowStart || windowEnd > windowStart + 366 * DAY || !splitWindowOk(windowStart, windowEnd, endsOnMonthStart(windowEnd), draft.rule === "picks" || eventWindow)) return "window";
  if (!Number.isInteger(draft.payoutDays) || !payoutDaysOkFor(draft.rule === "split", draft.payoutDays)) return "payout_days";
  if (draft.excludedLogins.length > MAX_EXCLUDED || draft.excludedLogins.some((name) => !login.test(name))) return "excluded";
  return null;
}

/** @throws {never} */
export function payoutDeadlineOf(draft: PrizeDraft): number {
  return draft.windowEnd + draft.payoutDays * DAY;
}

/** @throws {never} */
export function prizeIdOf(recordId: string): Hex {
  return keccak256(encodePacked(["string", "string"], ["slop-prize-v1", recordId]));
}

/** @throws {never} */
export function pickSourceDigest(vault: EvmAddress, batch: number, actorId: bigint): Hex {
  return keccak256(encodePacked(["string", "address", "uint32", "uint64"], ["slop-prize-pick-v1", vault, batch, actorId]));
}

/** @throws {never} */
export function splitSourceDigest(vault: EvmAddress, actorId: bigint): Hex {
  return keccak256(encodePacked(["string", "address", "uint64"], ["slop-prize-split-v1", vault, actorId]));
}

export type ListedRepository = { readonly fullName: string; readonly githubId: string };

function recordOf(value: unknown): Readonly<Record<string, unknown>> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Readonly<Record<string, unknown>>) : undefined;
}

/** @throws {never} */
export function listedRepositoryIn(manifestText: string, key: string): ListedRepository | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(manifestText);
  } catch {
    return undefined;
  }
  const manifest = recordOf(parsed);
  if (manifest === undefined || manifest.listingTier === "retired" || !Array.isArray(manifest.repositories)) return undefined;
  const index = manifest.repositories.findIndex((entry) => {
    const repository = recordOf(entry);
    const aliases: readonly unknown[] = Array.isArray(repository?.aliases) ? (repository.aliases as readonly unknown[]) : [];
    const names = [repository?.id, ...aliases];
    return names.some((name) => typeof name === "string" && name.toLowerCase() === key);
  });
  const repository = recordOf(manifest.repositories[index]);
  if (repository === undefined || typeof repository.id !== "string") return undefined;
  const githubId = index === 0 ? recordOf(manifest.authority)?.repositoryId : repository.githubId;
  if ((typeof githubId !== "string" && typeof githubId !== "number") || String(githubId) === "") return undefined;
  return { fullName: repository.id, githubId: String(githubId) };
}
