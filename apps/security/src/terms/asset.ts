// spec/security/terms.md, "Paid terms carry their split, funding policy, eligibility class and asset"; spec/security/terms.md, "A fixed offer permits its receipt-time gross amount or no award"
import type { AwardSplit } from "../../gen/security__terms.ts";
import { feeOnTop, platformShare, researcherShare, splitPossible } from "./kernel.ts";

export interface AwardShares {
  readonly grossMinor: string;
  readonly researcherMinor: string;
  readonly slopMinor: string;
}

export type SplitOutcome = { readonly kind: "split"; readonly shares: AwardShares } | { readonly kind: "indivisible"; readonly message: string };

const baseUnits = /^[0-9]+$/u;
const maxBaseUnits = (1n << 128n) - 1n;

/** @throws {never} */
export function limbsOf(base: string): number[] {
  if (!baseUnits.test(base)) return [];
  const digits = base.replace(/^0+(?=.)/u, "");
  if (digits.length > 39 || BigInt(digits) > maxBaseUnits) return [];
  const parts: number[] = [];
  for (let end = digits.length; end > 0; end -= 3) parts.push(Number(digits.slice(Math.max(0, end - 3), end)));
  return parts;
}

/** @throws {never} */
export function awardSplit(grossMinor: string, split: AwardSplit): SplitOutcome {
  if (!baseUnits.test(grossMinor)) return { kind: "indivisible", message: "gross amount must be positive integer minor units" };
  const digits = grossMinor.replace(/^0+(?=.)/u, "");
  if (digits.length > 39) return { kind: "indivisible", message: "gross amount must be positive integer minor units" };
  const gross = BigInt(digits);
  if (gross > maxBaseUnits) return { kind: "indivisible", message: "gross amount must be positive integer minor units" };
  const canonicalGross = gross.toString();
  if (split === "FeeOnTop")
    return gross > 0n ? { kind: "split", shares: { grossMinor: canonicalGross, researcherMinor: canonicalGross, slopMinor: feeOnTop(gross).toString() } } : { kind: "indivisible", message: "gross amount must be positive integer minor units" };
  const full = split === "FullAward";
  if (!splitPossible(gross, full)) return { kind: "indivisible", message: "gross amount must be divisible by four minor units so the 75/25 split is exact" };
  return { kind: "split", shares: { grossMinor: canonicalGross, researcherMinor: researcherShare(gross, full).toString(), slopMinor: platformShare(gross, full).toString() } };
}
