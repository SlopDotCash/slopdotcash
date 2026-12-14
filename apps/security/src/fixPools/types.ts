// spec/security/fixPools.md, "A new programme charges the 15% security fee on top while earlier 75/25 programmes keep their immutable terms"; spec/security/fixPools.md, "Shipping precedes disclosure, finalized payouts settle once, and undisclosed findings never declassify"
import type { FeeMode, FindingVisibility, FixStage, PoolStatus, ProgrammeKind } from "../../gen/security__fixPools.ts";
import { type AwardShares, awardSplit, limbsOf } from "../terms/asset.ts";

export type FixPoolKindText = "fix-pool" | "continuous-monthly";
export type FixPoolStatusText = "paused" | "open" | "closed";
export type FixPoolFeeModeText = "deduct-from-gross-75-25" | "sponsor-on-top-15";
export type FixStageText = "open" | "fix-submitted" | "fix-accepted" | "shipped";
export type FindingVisibilityText = "private" | "disclosed";

export const kindToText = {
  FixPool: "fix-pool",
  ContinuousMonthly: "continuous-monthly",
} as const satisfies Readonly<Record<ProgrammeKind, FixPoolKindText>>;

export const textToKind = {
  "fix-pool": "FixPool",
  "continuous-monthly": "ContinuousMonthly",
} as const satisfies Readonly<Record<FixPoolKindText, ProgrammeKind>>;

export const statusToText = {
  Paused: "paused",
  Open: "open",
  Closed: "closed",
} as const satisfies Readonly<Record<Exclude<PoolStatus, "Draft">, FixPoolStatusText>>;

export const textToStatus = {
  paused: "Paused",
  open: "Open",
  closed: "Closed",
} as const satisfies Readonly<Record<FixPoolStatusText, Exclude<PoolStatus, "Draft">>>;

export const feeModeToText = {
  DeductFromGross75_25: "deduct-from-gross-75-25",
  SponsorOnTop15: "sponsor-on-top-15",
} as const satisfies Readonly<Record<FeeMode, FixPoolFeeModeText>>;

export const textToFeeMode = {
  "deduct-from-gross-75-25": "DeductFromGross75_25",
  "sponsor-on-top-15": "SponsorOnTop15",
} as const satisfies Readonly<Record<FixPoolFeeModeText, FeeMode>>;

export const stageToText = {
  SlotOpen: "open",
  FixSubmitted: "fix-submitted",
  FixAccepted: "fix-accepted",
  FixShipped: "shipped",
} as const satisfies Readonly<Record<Exclude<FixStage, "SlotEmpty">, FixStageText>>;

export const textToStage = {
  open: "SlotOpen",
  "fix-submitted": "FixSubmitted",
  "fix-accepted": "FixAccepted",
  shipped: "FixShipped",
} as const satisfies Readonly<Record<FixStageText, Exclude<FixStage, "SlotEmpty">>>;

export const visibilityToText = {
  Private: "private",
  Disclosed: "disclosed",
} as const satisfies Readonly<Record<FindingVisibility, FindingVisibilityText>>;

export const textToVisibility = {
  private: "Private",
  disclosed: "Disclosed",
} as const satisfies Readonly<Record<FindingVisibilityText, FindingVisibility>>;

export interface PublicFixSlotView {
  readonly id: string;
  readonly slotIndex: number;
  readonly fixedAwardMinor: string;
  readonly reservedMinor: string;
  readonly shares: AwardShares;
  readonly stage: FixStageText;
  readonly visibility: FindingVisibilityText;
  readonly acceptedMonth: number;
  readonly settledReceiptId: string | null;
  readonly findingSha256: string | null;
  readonly disclosedFinding: string | null;
}

export interface PrivateFixSlotView {
  readonly id: string;
  readonly slotIndex: number;
  readonly fixedAwardMinor: string;
  readonly reservedMinor: string;
  readonly shares: AwardShares;
  readonly stage: FixStageText;
  readonly visibility: FindingVisibilityText;
  readonly findingSha256: string;
  readonly privateFinding: string;
  readonly fixAuthorGithubId: string | null;
  readonly submittedPatchSha256: string | null;
  readonly acceptedPatchSha256: string | null;
  readonly acceptedByGithubId: string | null;
  readonly acceptedMonth: number;
  readonly settledReceiptId: string | null;
}

export interface PublicFixProgrammeView {
  readonly id: string;
  readonly projectId: string;
  readonly kind: FixPoolKindText;
  readonly status: FixPoolStatusText;
  readonly feeMode: FixPoolFeeModeText;
  readonly asset: string;
  readonly poolBudgetMinor: string;
  readonly defaultAwardMinor: string;
  readonly monthlyBudgetMinor: string;
  readonly monthlyPriceMinor: string;
  readonly activeMonth: number;
  readonly monthSpendMinor: string;
  readonly monthsRecorded: ReadonlyArray<number>;
  readonly committedMinor: string;
  readonly openReservedMinor: string;
  readonly fundingFinalized: boolean;
  readonly fundingObservedAt: string | null;
  readonly fundingAsset: string;
  readonly fundingFreeMinor: string;
  readonly revision: number;
  readonly slots: ReadonlyArray<PublicFixSlotView>;
}

const canonicalMinor = /^(?:0|[1-9][0-9]*)$/u;
const positiveMinor = /^[1-9][0-9]*$/u;
const sha256Pattern = /^[0-9a-f]{64}$/u;
const positiveIdPattern = /^[1-9][0-9]{0,15}$/u;
const programmeIdPattern = /^sfp_[A-Za-z0-9_-]{6,76}$/u;
const vulnerabilityIdPattern = /^sfv_[A-Za-z0-9_-]{6,76}$/u;

/** @throws {never} */
export function validCanonicalMinor(value: string): boolean {
  return canonicalMinor.test(value) && value.length <= 39;
}

/** @throws {never} */
export function validPositiveMinor(value: string): boolean {
  return positiveMinor.test(value) && value.length <= 39;
}

/** @throws {never} */
export function validSha256Hex(value: string): boolean {
  return sha256Pattern.test(value);
}

/** @throws {never} */
export function validGithubId(value: string): boolean {
  // The store converts ids with githubNumber (privacy/reads.vibe), which keeps only safe
  // integers: a longer or unsafe id would become 0 (sponsor) or be silently dropped
  // (reviewers), so refuse it here instead of recording a programme nobody can act for.
  return positiveIdPattern.test(value) && Number.isSafeInteger(Number(value));
}

/** @throws {never} */
export function validProgrammeId(value: string): boolean {
  return programmeIdPattern.test(value);
}

/** @throws {never} */
export function validVulnerabilityId(value: string): boolean {
  return vulnerabilityIdPattern.test(value);
}

/** @throws {never} */
export function minorToLimbs(value: string): number[] {
  return validCanonicalMinor(value) ? limbsOf(value) : [];
}

/** @throws {never} */
export function limbsToMinor(limbs: ReadonlyArray<number>): string {
  if (limbs.length === 0) return "0";
  let total = 0n;
  for (let i = limbs.length - 1; i >= 0; i -= 1) {
    total = total * 1000n + BigInt(limbs[i] ?? 0);
  }
  return total.toString();
}

/** @throws {never} */
export function fixAwardShares(minor: string, feeMode: FeeMode): AwardShares | undefined {
  const split = awardSplit(minor, feeMode === "SponsorOnTop15" ? "FeeOnTop" : "StandardSplit");
  return split.kind === "split" ? split.shares : undefined;
}

/** @throws {never} */
export function reservedMinorForShares(shares: AwardShares, feeMode: FeeMode): string {
  return feeMode === "SponsorOnTop15" ? (BigInt(shares.researcherMinor) + BigInt(shares.slopMinor)).toString() : shares.grossMinor;
}
