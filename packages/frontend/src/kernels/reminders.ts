// spec/frontend/views.md, "A cycle reminds viewers to check funding from seven days before close only for an unsettled monthly pool with a non-zero cap"
import { fundingReminderVisible, type ReminderLifecycle } from "../../gen/frontend__views.ts";

export type CycleState = "closed-no-awards" | "external-provisional" | "live" | "paid" | "payment-ready" | "review" | "settlement-planned" | "wound-up";

export type CycleRewardKind = "external-prize-share" | "monthly-pool";

export interface CycleReminder {
  readonly kind: "funding-check";
  readonly message: string;
}

const lifecycles = {
  "closed-no-awards": "ClosedNoAwards",
  "external-provisional": "ExternalProvisional",
  live: "LiveCycle",
  paid: "PaidCycle",
  "payment-ready": "PaymentReady",
  review: "InReview",
  "settlement-planned": "SettlementPlanned",
  "wound-up": "WoundUp",
} as const satisfies Record<CycleState, ReminderLifecycle>;

export const fundingCheck: CycleReminder = Object.freeze({ kind: "funding-check", message: "This record does not verify the month's funding status." });

/** @throws {never} */
export function cycleSettlementReminder({ closesAtMs, capMinor, kind, nowMs, settled, state }: {
  closesAtMs: number;
  capMinor: bigint;
  kind: CycleRewardKind;
  nowMs: number;
  settled: boolean;
  state: CycleState;
}): CycleReminder | undefined {
  const visible = fundingReminderVisible({
    monthlyPool: kind === "monthly-pool",
    settled,
    lifecycle: lifecycles[state],
    msSinceClose: nowMs - closesAtMs,
    capPositive: capMinor > 0n,
  });
  return visible ? fundingCheck : undefined;
}

const recordedName = (name: string): string => name.trim().toLowerCase().replace(/[ _]+/gu, "-");
const cycleStates: ReadonlyArray<CycleState> = ["closed-no-awards", "external-provisional", "live", "paid", "payment-ready", "review", "settlement-planned", "wound-up"];
const cycleRewardKinds: ReadonlyArray<CycleRewardKind> = ["external-prize-share", "monthly-pool"];

/** @throws {never} */
export function cycleSettlementReminderForRecorded({ closesAtMs, capMinor, kind, nowMs, settled, state }: {
  closesAtMs: number;
  capMinor: bigint;
  kind: string;
  nowMs: number;
  settled: boolean;
  state: string;
}): CycleReminder | undefined {
  const recordedState = cycleStates.find((candidate) => candidate === recordedName(state));
  const recordedKind = cycleRewardKinds.find((candidate) => candidate === recordedName(kind));
  if (recordedState === undefined || recordedKind === undefined) return undefined;
  return cycleSettlementReminder({ closesAtMs, capMinor, kind: recordedKind, nowMs, settled, state: recordedState });
}
