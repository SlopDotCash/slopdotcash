//@ backend dafny
// spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum"; spec/points/allocation.md, "Source eligibility and fixed financial history are checked before any allocation is written"
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- referenced in Dafny //@ ensures contract
import { sizePoints } from "../../../gen/points__allocation.ts";

export type ScoreTier = "micro" | "small" | "medium" | "large" | "xl" | "exceptional";
export type ValueTier = "none" | ScoreTier;
export type ReviewTier = "none" | "triage" | "standard" | "deep" | "specialist";

export const scoreTiers: ScoreTier[] = ["micro", "small", "medium", "large", "xl", "exceptional"];
/** @throws {never} */
//@ pure
export function scoreTierThirds(tier: ScoreTier): number {
  const recorded = typeof tier === "string" ? tier.trim().toLowerCase() : tier;
  return recorded === "micro" ? 1 : recorded === "small" ? 3 : recorded === "medium" ? 9 : recorded === "large" ? 24 : recorded === "xl" ? 45 : 75;
}

/** @throws {never} */
//@ pure
export function valueTierThirds(tier: ValueTier): number {
  const recorded = typeof tier === "string" ? tier.trim().toLowerCase() : tier;
  return recorded === "none" ? 0 : recorded === "micro" ? 1 : recorded === "small" ? 3 : recorded === "medium" ? 9 : recorded === "large" ? 24 : recorded === "xl" ? 45 : 75;
}

/** @throws {never} */
//@ pure
export function reviewTierThirds(tier: ReviewTier): number {
  const recorded = typeof tier === "string" ? tier.trim().toLowerCase() : tier;
  return recorded === "none" ? 0 : recorded === "triage" ? 1 : recorded === "standard" ? 3 : recorded === "deep" ? 9 : 24;
}

/** @throws {never} */
export function scoreTierBand(tier: ScoreTier): number {
  //@ ensures \result >= 0 && \result <= 5
  //@ ensures sizePoints(\result) === 10 * scoreTierThirds(tier)
  switch (typeof tier === "string" ? tier.trim().toLowerCase() : tier) {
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
  const recorded = typeof tier === "string" ? tier.trim().toLowerCase() : tier;
  return recorded === "none" ? 0
    : recorded === "micro" ? 0
    : recorded === "small" ? 1
    : recorded === "medium" ? 2
    : recorded === "large" ? 3
    : recorded === "xl" ? 4
    : 5;
}

/** @throws {never} */
export function reviewTierPoints(tier: ReviewTier): number {
  //@ ensures \result === 10 * reviewTierThirds(tier)
  //@ ensures tier !== "none" ==> (\result === 10 || \result === 30 || \result === 90 || \result === 240)
  return 10 * reviewTierThirds(tier);
}
