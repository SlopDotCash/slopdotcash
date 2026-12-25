// spec/frontend/projections.md, "Award, funding and settlement status are independent facts"
import { pointsOf } from "@repo/points/client";
import type { CycleContributorState, CycleIndexEntry, CycleState } from "@repo/settlement/client";
import type { StatusProps } from "@repo/ui";

type Lifecycle = Pick<CycleIndexEntry, "approvedAt" | "reviewEndsAt" | "state">;

const cycleStates: Readonly<Record<CycleState, string>> = {
  "closed-no-awards": "Closed, no awards",
  "external-provisional": "Provisional",
  review: "Under review",
  "payment-ready": "Approved",
  "settlement-planned": "Payment ready",
  paid: "Paid",
  "wound-up": "Held",
};

const contributorStates: Readonly<Record<CycleContributorState, string>> = {
  proposed: "Under review",
  approved: "Approved",
  excluded: "Excluded",
  "external-share": "External prize share",
  unclaimed: "Awaiting wallet",
  held: "Held",
  "held-below-minimum": "Held · below min",
  paid: "Paid",
};

/** @throws {never} */
export function contributorStateLabel(state: CycleContributorState): string {
  return contributorStates[state];
}

/** @throws {never} */
export function cycleStateLabel(state: CycleState): string {
  return cycleStates[state];
}

function reviewEndExists(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})T/u.exec(value);
  if (match === null || !Number.isFinite(Date.parse(value))) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  return daysInMonth !== undefined && day >= 1 && day <= daysInMonth;
}

/** @throws {never} */
export function awaitingApproval(cycle: Lifecycle, nowMs: number): boolean {
  return cycle.state === "review" && cycle.approvedAt === null && cycle.reviewEndsAt !== null && reviewEndExists(cycle.reviewEndsAt) && Date.parse(cycle.reviewEndsAt) <= nowMs;
}

/** @throws {never} */
export function cycleLifecycleLabel(cycle: Lifecycle, nowMs: number): string {
  return awaitingApproval(cycle, nowMs) ? "Awaiting approval" : cycleStates[cycle.state];
}

/** @throws {never} */
export function cycleLifecyclePresentation(cycle: Lifecycle, nowMs: number): StatusProps["presentation"] {
  const label = cycleLifecycleLabel(cycle, nowMs);
  if (cycle.state === "paid") return { tone: "Positive", icon: "Check", label };
  if (cycle.state === "wound-up" || awaitingApproval(cycle, nowMs)) return { tone: "Caution", icon: "Clock", label };
  if (cycle.state === "closed-no-awards") return { tone: "Neutral", icon: "Slash", label };
  return { tone: "Notice", icon: "Dot", label };
}

/** @throws {never} */
export function pointsText(thirds: number): string {
  return pointsOf(thirds).toLocaleString("en-US");
}

/** @throws {never} */
export function percentText(partsPerMillion: number | bigint): string {
  if (typeof partsPerMillion === "number" && !Number.isFinite(partsPerMillion)) return `${partsPerMillion}%`;
  const ppm = typeof partsPerMillion === "bigint" ? partsPerMillion : BigInt(Math.round(partsPerMillion));
  const hundredths = ppm >= 0n ? (ppm + 50n) / 100n : -((-ppm + 50n) / 100n);
  const sign = hundredths < 0n ? "-" : "";
  const absolute = hundredths < 0n ? -hundredths : hundredths;
  return `${sign}${absolute / 100n}.${String(absolute % 100n).padStart(2, "0")}%`;
}
