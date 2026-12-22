// spec/settlement/monthly.md, "Only a current owner, steward or repository administrator changes another recipient's amount"; spec/settlement/monthly.md, "The owner may finalize early; the coordinator freezes at the cutoff unless the default is off"; spec/frontend/projections.md, "Award, funding and settlement status are independent facts"; spec/settlement/ownerTransactions.md, "The pending request is saved before the wallet call and recovered without resubmission"; spec/frontend/projections.md, "Payment states keep award, funding and settlement apart"
import { decodeBytes32, escrowAbi } from "@repo/settlement/chain/evm/abi";
import { commitAwardCalldata } from "@repo/settlement/chain/evm/actions";
import type { MonthlyAsset, MonthlyAwardState } from "@repo/settlement/client";
import { decimalRefusalMessage, formatBaseUnits, parseDecimalAmount } from "@repo/settlement/kernels/amounts";
import { FIRST_PERIOD, formatPeriod, isPeriod, parsePeriod, shiftPeriod } from "@repo/settlement/kernels/calendar";
import type { StatusProps } from "@repo/ui";
import { decodeFunctionData } from "viem";
import { lastReachableMonth } from "../../../../gen/frontend__ownerMonthly.ts";
import { type AwardDisplay, type AwardFacts, awardPresentation as decisionPresentation, paymentDisplay, paymentPresentation } from "../../../../gen/frontend__projections.ts";
import { assetSymbol, knownAssetSymbol } from "../../../kernels/assetText.ts";
import { storageKeys } from "../../../platform/storage.vibe";
import type { SlotStorage } from "../../../wallets/core/slots.ts";
import { readText } from "../../../wallets/owner/flowSlots.ts";
import type { OwnerPlan } from "../../../wallets/owner/ownerPlans.schema.ts";
import type { FundingReward } from "../vault/project.schema.ts";

export type Presentation = StatusProps["presentation"];

export interface MonthBounds {
  readonly first: string;
  readonly last: string;
  readonly start: string;
}

export type ParsedGross = { readonly kind: "Parsed"; readonly base: string } | { readonly kind: "Refused"; readonly message: string };

export interface SavedAward {
  readonly githubUserId: string;
  readonly gross: bigint;
  readonly sourceDigest: string;
}

const monthFormat = new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "UTC", year: "numeric" });
const zeroAmount = /^0*(\.0*)?$/u;
const wholeBaseUnits = /^[1-9][0-9]{0,19}$/u;
const elizaOctober = "2026-10";
const recordedText = (value: string) => value.trim();
const recordedWord = (value: string) => value.trim().toLowerCase();

/** @throws {never} */
export function monthText(period: string): string {
  const recorded = recordedText(period);
  const parsed = parsePeriod(recorded);
  return parsed === undefined ? recorded : monthFormat.format(new Date(Date.UTC(Math.trunc(parsed / 100), (parsed % 100) - 1, 1)));
}

/** @throws {never} */
export function shiftMonth(period: string, months: number): string {
  const recorded = recordedText(period);
  const parsed = parsePeriod(recorded);
  if (parsed === undefined) return recorded;
  try {
    return formatPeriod(shiftPeriod(parsed, months));
  } catch {
    return recorded;
  }
}

/** @throws {never} */
export function monthBounds(projectId: string, publicMonths: ReadonlyArray<string>, nowMs: number, cycleCaps?: FundingReward["cycleCaps"]): MonthBounds {
  const recordedProject = recordedWord(projectId);
  const months = [...new Set(publicMonths.map(recordedText).filter((month) => parsePeriod(month) !== undefined))].sort();
  const firstPeriod = formatPeriod(FIRST_PERIOD);
  const earliest = months[0];
  const latest = months.at(-1);
  const current = parsePeriod(new Date(nowMs).toISOString().slice(0, 7));
  const lastClosed = current === undefined ? firstPeriod : shiftMonth(formatPeriod(current), -1);
  const reachable = lastReachableMonth(recordedProject, Math.floor(nowMs / 1000), parsePeriod(lastClosed) ?? FIRST_PERIOD);
  const last = isPeriod(reachable) ? formatPeriod(reachable) : lastClosed;
  const first = earliest !== undefined && earliest < firstPeriod ? earliest : firstPeriod;
  const recordedElizaOctober = recordedProject === "eliza" && lastClosed >= elizaOctober && cycleCaps?.some(({ cycleId }) => recordedText(cycleId) === elizaOctober) === true;
  return {
    first: recordedElizaOctober && elizaOctober < first ? elizaOctober : first,
    last,
    start: latest !== undefined && latest > last ? latest : last,
  };
}

/** @throws {never} */
export function monthsBetween(first: string, last: string): ReadonlyArray<string> {
  const months: string[] = [];
  for (let month = recordedText(first); month <= recordedText(last) && months.length < 1200; month = shiftMonth(month, 1)) {
    months.push(month);
    if (shiftMonth(month, 1) === month) break;
  }
  return months;
}

/** @throws {never} */
export function commitmentKey(projectId: string, period: string): string {
  return `${storageKeys.awardCommitment.key}${recordedText(projectId)}:${recordedText(period)}`;
}

/** @throws {never} */
export function savedCommitmentMonths(storage: SlotStorage | undefined, projectId: string, months: ReadonlyArray<string>): ReadonlyArray<string> {
  return months.map(recordedText).filter((month) => readText(storage, commitmentKey(projectId, month)) !== null);
}

/** @throws {never} */
export function editableUnits(base: string, decimals: number | null): string {
  const recorded = recordedText(base);
  if (decimals === null) return recorded;
  try {
    return formatBaseUnits({ value: BigInt(recorded), decimals, grouping: false });
  } catch {
    return recorded;
  }
}

/** @throws {never} */
export function parsedGross(text: string, decimals: number | null): ParsedGross {
  const trimmed = text.trim();
  if (zeroAmount.test(trimmed) && /\d/u.test(trimmed)) return { kind: "Parsed", base: "0" };
  if (decimals === null) return wholeBaseUnits.test(trimmed) ? { kind: "Parsed", base: trimmed } : { kind: "Refused", message: "Enter a whole number of token base units." };
  const parsed = parseDecimalAmount({ text: trimmed, decimals });
  return parsed.kind === "Parsed" ? { kind: "Parsed", base: parsed.amount.toString() } : { kind: "Refused", message: decimalRefusalMessage[parsed.reason](decimals) };
}

/** @throws {never} */
export function amountText(asset: MonthlyAsset | null): (base: string) => string {
  return (base) => {
    const recorded = recordedText(base);
    if (asset === null) return `${recorded} token base units`;
    try {
      const known = knownAssetSymbol(asset);
      const symbol = known ?? (asset.symbol === null ? undefined : assetSymbol({ kind: "token", symbol: recordedText(asset.symbol) }));
      const value = formatBaseUnits({ value: BigInt(recorded), decimals: asset.assetDecimals });
      return symbol === undefined ? value : `${value} ${symbol}`;
    } catch {
      return `${recorded} token base units`;
    }
  };
}

/** @throws {SyntaxError} */
export function sumOf(values: ReadonlyArray<string>): string {
  return values.reduce((sum, value) => sum + BigInt(recordedText(value)), 0n).toString();
}

/** @throws {never} */
export function secondsOf(iso: string | null): number {
  if (iso === null) return 0;
  const millis = Date.parse(recordedText(iso));
  return Number.isFinite(millis) ? Math.floor(millis / 1000) : 0;
}

/** @throws {never} */
export function isoOf(seconds: number): string {
  const date = new Date(seconds * 1000);
  return Number.isNaN(date.getTime()) ? new Date(0).toISOString() : date.toISOString();
}

/** @throws {never} */
export function isCut(parsed: ParsedGross, proposed: string): boolean {
  return parsed.kind === "Parsed" && BigInt(recordedText(parsed.base)) < BigInt(recordedText(proposed));
}

const awardFacts: Readonly<Record<MonthlyAwardState, AwardFacts>> = {
  excluded: { decision: "ExcludedAward", funding: "Funded", wallet: true, scheduled: false, held: false, submitted: false, exactFinality: false },
  underfunded: { decision: "ApprovedAward", funding: "Underfunded", wallet: true, scheduled: false, held: false, submitted: false, exactFinality: false },
  "awaiting-reservation": { decision: "ApprovedAward", funding: "Funded", wallet: true, scheduled: false, held: false, submitted: false, exactFinality: false },
  reserved: { decision: "ApprovedAward", funding: "Funded", wallet: true, scheduled: true, held: false, submitted: false, exactFinality: false },
  paid: { decision: "ApprovedAward", funding: "Funded", wallet: true, scheduled: false, held: false, submitted: true, exactFinality: true },
  conflict: { decision: "ApprovedAward", funding: "Funded", wallet: true, scheduled: false, held: true, submitted: false, exactFinality: false },
};

const awardLabels: Readonly<Record<MonthlyAwardState, string>> = {
  underfunded: "Underfunded",
  excluded: "Excluded: account banned",
  "awaiting-reservation": "Approved: ready to reserve",
  reserved: "Reserved, not yet paid",
  paid: "Paid",
  conflict: "Conflict: another award holds this source",
};

/** @throws {never} */
function look(display: AwardDisplay): Omit<Presentation, "label"> {
  switch (display.tag) {
    case "InvalidAward":
      return { tone: "Negative", icon: "Alert" };
    case "DecisionState": {
      const { tone, icon } = decisionPresentation(display.decision);
      return { tone, icon };
    }
    case "PaymentState": {
      const { tone, icon } = paymentPresentation(display.payment);
      return { tone, icon };
    }
  }
}

/** @throws {never} */
export function awardPresentation(state: MonthlyAwardState): Presentation {
  const recorded = recordedWord(state) as MonthlyAwardState;
  return { ...look(paymentDisplay(awardFacts[recorded])), label: awardLabels[recorded] };
}

/** @throws {never} */
export function savedAward(plan: OwnerPlan | undefined): SavedAward | undefined {
  if (plan === undefined || recordedText(plan.kind) !== "evmCall" || !("data" in plan)) return undefined;
  const recordedData = recordedText(plan.data);
  try {
    const call = decodeFunctionData({ abi: escrowAbi, data: recordedData as `0x${string}` });
    if (call.functionName !== "commitAward") return undefined;
    const [rawId, actor, gross, rawSource] = call.args;
    const id = decodeBytes32(rawId);
    const sourceDigest = decodeBytes32(rawSource);
    if (id === undefined || sourceDigest === undefined || commitAwardCalldata({ purpose: "OrdinaryPurpose", id, actor, gross, sourceDigest }) !== recordedData) return undefined;
    return { githubUserId: actor.toString(), gross, sourceDigest: sourceDigest.slice(2).toLowerCase() };
  } catch {
    return undefined;
  }
}
