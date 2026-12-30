// spec/backend/submissionFeeTerms.md, "The submission fee terms are published constants that change only by a reviewed change"
import { maxMinor, minMinor, slopShareBps, stableDecimals } from "../../gen/backend__submissionFeeTerms.ts";

const digits = /^[0-9]+$/u;

export const stableUnit = 10n ** BigInt(stableDecimals);
export const minUnits = BigInt(minMinor);
export const maxUnits = BigInt(maxMinor);
export const slopShareUnits = BigInt(slopShareBps);

/** @throws {never} */
export function digitUnits(text: string): bigint | undefined {
  return digits.test(text) ? BigInt(text) : undefined;
}

/** @throws {never} */
export function monthlyCapMinor(reward: Readonly<Record<string, unknown>> | undefined, month: string): bigint {
  if (reward?.["kind"] !== "monthly-pool") return 0n;
  const caps: ReadonlyArray<unknown> = Array.isArray(reward["cycleCaps"]) ? reward["cycleCaps"] : [];
  const named = caps.find((cap): cap is Readonly<Record<string, unknown>> => typeof cap === "object" && cap !== null && "cycleId" in cap && cap.cycleId === month);
  const minor = named?.["monthlyCapMinor"] ?? reward["monthlyCapMinor"];
  return typeof minor === "string" && /^[0-9]{1,78}$/u.test(minor) ? BigInt(minor) : 0n;
}
