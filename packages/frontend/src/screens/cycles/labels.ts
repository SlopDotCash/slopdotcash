// spec/frontend/projections.md, "Award, funding and settlement status are independent facts"; spec/settlement/monthly.md, "The owner may finalize early; the coordinator freezes at the cutoff unless the default is off"
import { pointsOf } from "@repo/points/client";
import type { CycleContributorState, CycleIndexEntry, CycleState } from "@repo/settlement/client";
import { automaticCutoffAt, parsePeriod } from "@repo/settlement/kernels/calendar";
import type { StatusProps } from "@repo/ui";

type Lifecycle = Pick<CycleIndexEntry, "approvedAt" | "cycleId" | "kind" | "reviewEndsAt" | "state">;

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

/** @throws {never} */
export function cycleReviewBoundaryMs(cycle: Pick<CycleIndexEntry, "cycleId" | "kind" | "reviewEndsAt">): number | undefined {
  if (cycle.kind === "monthly-pool") {
    const period = parsePeriod(cycle.cycleId);
    const cutoff = period === undefined ? undefined : automaticCutoffAt(period);
    if (cutoff !== undefined) return cutoff * 1000;
  }
  return cycle.reviewEndsAt === null ? undefined : Date.parse(cycle.reviewEndsAt);
}

/** @throws {never} */
export function awaitingApproval(cycle: Lifecycle, nowMs: number, cutoffMs?: number | null): boolean {
  if (cycle.state !== "review" || cycle.approvedAt !== null || cutoffMs === null) return false;
  const endsAt = cutoffMs ?? cycleReviewBoundaryMs(cycle);
  return endsAt !== undefined && Number.isFinite(endsAt) && endsAt <= nowMs;
}

/** @throws {never} */
export function cycleLifecycleLabel(cycle: Lifecycle, nowMs: number, cutoffMs?: number | null): string {
  return awaitingApproval(cycle, nowMs, cutoffMs) ? "Awaiting approval" : cycleStates[cycle.state];
}

/** @throws {never} */
export function cycleLifecyclePresentation(cycle: Lifecycle, nowMs: number, cutoffMs?: number | null): StatusProps["presentation"] {
  const label = cycleLifecycleLabel(cycle, nowMs, cutoffMs);
  if (cycle.state === "paid") return { tone: "Positive", icon: "Check", label };
  if (cycle.state === "wound-up" || awaitingApproval(cycle, nowMs, cutoffMs)) return { tone: "Caution", icon: "Clock", label };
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
