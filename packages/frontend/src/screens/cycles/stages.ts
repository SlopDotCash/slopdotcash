// spec/frontend/views.md, "A cycle reminds viewers to check funding from seven days before close only for an unsettled monthly pool with a non-zero cap"; spec/frontend/views.md, "A cycle page publishes the month's pay day, and reads late only when a published record shows the month unsettled after it"; spec/settlement/monthly.md, "The owner may finalize early; the coordinator freezes at the cutoff unless the default is off"; spec/settlement/monthly.md, "A month with no complete ledger in its window is proposed late, with its cutoff 72 hours after the proposal is stored"
import type { CycleIndexEntry } from "@repo/settlement/client";
import { parseBaseUnits } from "@repo/settlement/kernels/amounts";
import { automaticCutoffAt, automaticPayDayAt, type Period } from "@repo/settlement/kernels/calendar";
import { fundingReminderVisible, type PaymentSettlement, paymentStage, type ReminderInput, type ReminderLifecycle } from "../../../gen/frontend__views.ts";
import { formatDateTime } from "../../app/format.ts";
import type { ProjectCycleView } from "../../projections/projectView.ts";
import { formatDate } from "../projects/index.ts";
import { awaitingApproval } from "./labels.ts";

export type Lifecycle = CycleIndexEntry["state"] | "live" | "closed";

export interface CycleFacts {
  readonly record: CycleIndexEntry | undefined;
  readonly view: ProjectCycleView | undefined;
  readonly period: Period;
  readonly capMinor: bigint;
  readonly from: string;
  readonly to: string;
  readonly nowMs: number;
  readonly servedCutoffAt?: string | null;
}

export interface Stage {
  readonly label: string;
  readonly description: string;
}

const lifecycles: Readonly<Record<CycleIndexEntry["state"], ReminderLifecycle>> = {
  "closed-no-awards": "ClosedNoAwards",
  "external-provisional": "ExternalProvisional",
  paid: "PaidCycle",
  "payment-ready": "PaymentReady",
  review: "InReview",
  "settlement-planned": "SettlementPlanned",
  "wound-up": "WoundUp",
};

/** @throws {never} */
export function lifecycleOf({ record, view }: Pick<CycleFacts, "record" | "view">): Lifecycle {
  return record?.state ?? (view?.cycle.status === "live" ? "live" : "closed");
}

function reminderInput({ record, view, capMinor, to, nowMs }: CycleFacts): ReminderInput {
  const monthlyPool = (record?.kind ?? (view?.kind === "external-prize-share" ? "external-prize-share" : "monthly-pool")) === "monthly-pool";
  const lifecycle: ReminderLifecycle = record ? lifecycles[record.state] : view?.cycle.status === "live" ? "LiveCycle" : "InReview";
  const cap = record ? (parseBaseUnits(record.reward.capMinor) ?? 0n) : capMinor;
  return { monthlyPool, settled: (record?.settledAt ?? null) !== null, lifecycle, msSinceClose: nowMs - Date.parse(to), capPositive: cap > 0n };
}

/** @throws {never} */
export function reminderShown(facts: CycleFacts): boolean {
  return fundingReminderVisible(reminderInput(facts));
}

export function payDayMs(period: Period): number | undefined {
  const seconds = automaticPayDayAt(period);
  return seconds === undefined ? undefined : seconds * 1000;
}

function paymentDescription(facts: CycleFacts): string {
  const { monthlyPool, lifecycle, capPositive } = reminderInput(facts);
  const settledAt = facts.record?.settledAt ?? null;
  const settlement: PaymentSettlement = facts.record === undefined ? "SettlementUnknown" : settledAt === null ? "SettlementOpen" : "SettlementRecorded";
  const payDay = payDayMs(facts.period);
  const stage = paymentStage({ monthlyPool, payDayKnown: payDay !== undefined, settlement, lifecycle, msSincePayDay: payDay === undefined ? 0 : facts.nowMs - payDay, capPositive });
  const payDayText = payDay === undefined ? "" : formatDate(new Date(payDay).toISOString());
  switch (stage) {
    case "PayStagePaid":
      return settledAt === null ? "Unverified" : `Paid ${formatDate(settledAt)}`;
    case "PayStageDue":
      return `Pay day ${payDayText}`;
    case "PayStageLate":
      return `Late, pay day was ${payDayText}, still due`;
    case "PayStageReady":
      return "Ready";
    case "PayStageUnverified":
      return "Unverified";
    default: {
      const _exhaustive: never = stage;
      return _exhaustive;
    }
  }
}

/** @throws {never} */
export function ownerCutoffMs(period: Period): number | undefined {
  const seconds = automaticCutoffAt(period);
  return seconds === undefined ? undefined : seconds * 1000;
}

/** @throws {never} */
function dayExists(iso: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2}))?)?/u.exec(iso);
  if (match === null) return true;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  if (daysInMonth === undefined || day < 1 || day > daysInMonth) return false;
  return match[4] === undefined || (Number(match[4]) <= 23 && Number(match[5]) <= 59 && Number(match[6] ?? 0) <= 59);
}

export function shownCutoffMs({ period, servedCutoffAt }: Pick<CycleFacts, "period" | "servedCutoffAt">): number | undefined {
  const calendar = ownerCutoffMs(period);
  if (calendar === undefined || servedCutoffAt === undefined || servedCutoffAt === null) return calendar;
  const served = Date.parse(servedCutoffAt);
  return Number.isFinite(served) && dayExists(servedCutoffAt) ? served : calendar;
}

/** @throws {RangeError} */
export function contributionWindowText(from: string, to: string): string {
  return `${formatDate(from)}–${formatDate(new Date(Date.parse(to) - 1).toISOString())}`;
}

/** @throws {RangeError} */
export function stagesOf(facts: CycleFacts): { readonly stages: ReadonlyArray<Stage>; readonly current: number } {
  const { record, from, to, nowMs } = facts;
  const reviewClosed = record ? awaitingApproval(record, nowMs) : false;
  const cutoff = shownCutoffMs(facts);
  const lifecycle = lifecycleOf(facts);
  const current = record?.state === "paid" || record?.state === "settlement-planned" ? 3 : record?.state === "payment-ready" || reviewClosed ? 2 : lifecycle === "live" ? 0 : 1;
  const second: Stage =
    cutoff !== undefined
      ? { label: "Owner changes", description: `${cutoff <= nowMs ? "Closed" : "Closes"} ${formatDateTime(new Date(cutoff).toISOString())}` }
      : { label: "Review", description: record?.reviewEndsAt ? `${reviewClosed ? "Ended" : "Ends"} ${formatDate(record.reviewEndsAt)}` : "—" };
  return {
    current,
    stages: [
      { label: "Contribution", description: contributionWindowText(from, to) },
      second,
      { label: "Approval", description: record?.approvedAt ? `Approved ${formatDate(record.approvedAt)}` : reviewClosed ? "Awaiting owner" : "—" },
      { label: "Payment", description: paymentDescription(facts) },
    ],
  };
}

/** @throws {never} */
export function terminalMessage(record: CycleIndexEntry | undefined): string | undefined {
  if (record?.kind === "external-prize-share") return "External prize · not paid by Slop";
  if (record?.state === "wound-up") return "Vault returned · awards unfunded";
  return undefined;
}

/** @throws {never} */
export function cycleTerminal(record: CycleIndexEntry | undefined): boolean {
  return terminalMessage(record) !== undefined || record?.state === "closed-no-awards";
}
