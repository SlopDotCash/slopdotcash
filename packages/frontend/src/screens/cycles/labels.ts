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

function recordedState(state: string): string {
  return state.trim().toLowerCase();
}

/** @throws {never} */
export function contributorStateLabel(state: CycleContributorState): string {
  const recorded = recordedState(state);
  return Object.hasOwn(contributorStates, recorded) ? (contributorStates[recorded as CycleContributorState] ?? state.trim()) : state.trim();
}

/** @throws {never} */
export function cycleStateLabel(state: CycleState): string {
  const recorded = recordedState(state);
  return Object.hasOwn(cycleStates, recorded) ? (cycleStates[recorded as CycleState] ?? state.trim()) : state.trim();
}

/** @throws {never} */
export function awaitingApproval(cycle: Lifecycle, nowMs: number): boolean {
  const approvedAt = cycle.approvedAt?.trim();
  const reviewEndsAt = cycle.reviewEndsAt?.trim();
  return recordedState(cycle.state) === "review" && !approvedAt && reviewEndsAt !== undefined && reviewEndsAt !== "" && Date.parse(reviewEndsAt) <= nowMs;
}

/** @throws {never} */
export function cycleLifecycleLabel(cycle: Lifecycle, nowMs: number): string {
  return awaitingApproval(cycle, nowMs) ? "Awaiting approval" : cycleStateLabel(cycle.state);
}

/** @throws {never} */
export function cycleLifecyclePresentation(cycle: Lifecycle, nowMs: number): StatusProps["presentation"] {
  const label = cycleLifecycleLabel(cycle, nowMs);
  const state = recordedState(cycle.state);
  if (state === "paid") return { tone: "Positive", icon: "Check", label };
  if (state === "wound-up" || awaitingApproval(cycle, nowMs)) return { tone: "Caution", icon: "Clock", label };
  if (state === "closed-no-awards") return { tone: "Neutral", icon: "Slash", label };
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
