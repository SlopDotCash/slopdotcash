//@ backend dafny
// spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum"; spec/points/allocation.md, "Source eligibility and fixed financial history are checked before any allocation is written"
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- referenced in Dafny //@ ensures contract
import { sizePoints } from "../../../gen/points__allocation.ts";

export type ScoreTier = "micro" | "small" | "medium" | "large" | "xl" | "exceptional";
export type ValueTier = "none" | ScoreTier;
export type ReviewTier = "none" | "triage" | "standard" | "deep" | "specialist";

export const scoreTiers: ScoreTier[] = ["micro", "small", "medium", "large", "xl", "exceptional"];

// A tier name is the same tier however it is cased or padded.
// Read raw, a "Micro" / " none " record fell through every
// comparison below to the exceptional maximum (75 thirds),
// and scoreTierBand returned no band at all.
function normalizedTier(tier: string): string {
  return tier.trim().toLowerCase();
}
/** @throws {never} */
//@ pure
export function scoreTierThirds(tier: ScoreTier): number {
  const normalized = normalizedTier(tier);
  return normalized === "micro" ? 1 : normalized === "small" ? 3 : normalized === "medium" ? 9 : normalized === "large" ? 24 : normalized === "xl" ? 45 : 75;
}

/** @throws {never} */
//@ pure
export function valueTierThirds(tier: ValueTier): number {
  const normalized = normalizedTier(tier);
  return normalized === "none" ? 0 : normalized === "micro" ? 1 : normalized === "small" ? 3 : normalized === "medium" ? 9 : normalized === "large" ? 24 : normalized === "xl" ? 45 : 75;
}

/** @throws {never} */
//@ pure
export function reviewTierThirds(tier: ReviewTier): number {
  const normalized = normalizedTier(tier);
  return normalized === "none" ? 0 : normalized === "triage" ? 1 : normalized === "standard" ? 3 : normalized === "deep" ? 9 : 24;
}

/** @throws {never} */
export function scoreTierBand(tier: ScoreTier): number {
  //@ ensures \result >= 0 && \result <= 5
  //@ ensures sizePoints(\result) === 10 * scoreTierThirds(tier)
  switch (normalizedTier(tier)) {
    case "micro":
      return 0;
    case "small":
      return 1;
    case "medium":
      return 2;
    case "large":
      return 3;
    case "xl":
      return 4;
    case "exceptional":
      return 5;
  }
}

/** @throws {never} */
export function valueTierBand(tier: ValueTier): number {
  //@ ensures \result >= 0 && \result <= 5
  //@ ensures sizePoints(\result) >= 10
  //@ ensures tier !== "none" ==> sizePoints(\result) === 10 * valueTierThirds(tier)
  const normalized = normalizedTier(tier);
  return normalized === "none" ? 0
    : normalized === "micro" ? 0
    : normalized === "small" ? 1
    : normalized === "medium" ? 2
    : normalized === "large" ? 3
    : normalized === "xl" ? 4
    : 5;
}

/** @throws {never} */
export function reviewTierPoints(tier: ReviewTier): number {
  //@ ensures \result === 10 * reviewTierThirds(tier)
  //@ ensures tier !== "none" ==> (\result === 10 || \result === 30 || \result === 90 || \result === 240)
  return 10 * reviewTierThirds(tier);
}
