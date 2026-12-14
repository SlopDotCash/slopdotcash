// spec/settlement/prizePots.md, "Story: Create a prize pot"; spec/settlement/prizePots.md, "Story: Sponsor picks name their source"; spec/settlement/prizePots.md, "At most the 500 highest weights share the free balance"
import { encodePacked, keccak256 } from "viem";
import type { EvmAddress } from "../chain/evm/abi.ts";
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
export const MIN_WHOLE_AMOUNT = 100n;
export const MAX_WHOLE_AMOUNT = 10_000_000n;
export const MAX_REPOSITORIES = 20;
export const MAX_EXCLUDED = 10;

const DAY = 86_400;
const repositoryName = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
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
export function prizeDraftProblem(draft: PrizeDraft, now: number): string | null {
  if (!plain(draft.title, 4, 80, false)) return "title";
  if (!plain(draft.description, 20, 2000, true)) return "description";
  const names = draft.repositories.map((name) => name.toLowerCase());
  if (names.length < 1 || names.length > MAX_REPOSITORIES || names.some((name) => !repositoryName.test(name)) || new Set(names).size !== names.length) return "repositories";
  if (!PRIZE_NETWORKS.includes(draft.network)) return "network";
  if (draft.rule !== "split" && draft.rule !== "picks") return "rule";
  const token = prizeTokenOf(draft.network, draft.token);
  if (token === undefined || token.address !== draft.token) return "token";
  if (!/^[1-9][0-9]*$/.test(draft.statedAmount) || BigInt(draft.statedAmount) < wholePrizeTokens(MIN_WHOLE_AMOUNT, token.decimals) || BigInt(draft.statedAmount) > wholePrizeTokens(MAX_WHOLE_AMOUNT, token.decimals)) return "amount";
  const { windowStart, windowEnd } = draft;
  if (!Number.isSafeInteger(windowStart) || !Number.isSafeInteger(windowEnd) || windowStart < now - DAY || windowEnd <= windowStart || windowEnd > windowStart + 366 * DAY) return "window";
  if (!Number.isInteger(draft.payoutDays) || draft.payoutDays < MIN_PAYOUT_DAYS || draft.payoutDays > MAX_PAYOUT_DAYS) return "payout_days";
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

export function repeatedJsonKey(text: string): boolean {
  const stack: Array<Set<string> | null> = []
  let index = 0
  const readString = (): string | undefined => {
    let value = ""
    index += 1
    while (index < text.length) {
      const char = text[index] ?? ""
      if (char === '"') {
        index += 1
        return value
      }
      if (char === "\\") {
        const next = text[index + 1] ?? ""
        if (next === "u") {
          const code = Number.parseInt(text.slice(index + 2, index + 6), 16)
          if (!Number.isFinite(code)) return undefined
          value += String.fromCharCode(code)
          index += 6
        } else {
          value += next === "b" ? "\b" : next === "f" ? "\f" : next === "n" ? "\n" : next === "r" ? "\r" : next === "t" ? "\t" : next
          index += 2
        }
      } else {
        value += char
        index += 1
      }
    }
    return undefined
  }
  while (index < text.length) {
    const char = text[index] ?? ""
    if (char === "{") {
      stack.push(new Set<string>())
      index += 1
    } else if (char === "[") {
      stack.push(null)
      index += 1
    } else if (char === "}" || char === "]") {
      stack.pop()
      index += 1
    } else if (char === '"') {
      const value = readString()
      if (value === undefined) return false
      let next = index
      while (next < text.length && " \t\n\r".includes(text[next] ?? "")) next += 1
      const top = stack.at(-1)
      if (text[next] === ":" && top instanceof Set) {
        if (top.has(value)) return true
        top.add(value)
      }
    } else {
      index += 1
    }
  }
  return false
}

/** @throws {never} */
export function listedRepositoryIn(manifestText: string, key: string): ListedRepository | undefined {
  if (repeatedJsonKey(manifestText)) return undefined;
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
