// spec/backend/mergeActivity.md, "A bounded daily run reads due repositories of active projects"; spec/backend/backlogRule.md, "Fifty or more waiting pull requests take a project out of rotation"; spec/backend/backlogRule.md, "Work waiting with no merge in fourteen days is dormant"
import { type BacklogRead, catchUpMaxHours, dormantHeld, dormantHours, dormantWarningDue, overLimit, overLimitHeld, readMaxAgeHours, startsAtHours } from "../../gen/backend__backlogRule.ts";

export const backlogWaitingLimit = overLimit;
export const dormantAfterDays = dormantHours / 24;
export const catchUpMaxDays = catchUpMaxHours / 24;
export const intakeCountMaxAgeMs = readMaxAgeHours * 60 * 60 * 1000;

const dayMs = 24 * 60 * 60 * 1000;
const ruleFromMs = startsAtHours * 3_600_000;
const isoInstant = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u;
const isoSecond = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/u;

export interface BacklogCountRow {
  readonly observedAt: string;
  readonly waitingOutside: number | null;
  readonly lastMergedAt: string | null;
}

export interface CatchUpEntry {
  readonly startedAt: string;
}

export interface BacklogSlopbotSettings {
  readonly catchUpUntil?: string | null;
  readonly catchUpHistory?: ReadonlyArray<CatchUpEntry>;
}

export interface BacklogProjectManifest {
  readonly id?: string;
  readonly status?: string;
  readonly listingTier?: string;
  readonly reward?: { readonly kind?: string; readonly monthlyCapMinor?: string; readonly cycleCaps?: ReadonlyArray<{ readonly cycleId?: string; readonly monthlyCapMinor?: string }> | null } | null;
  readonly securityBounty?: { readonly rewardMode?: string } | null;
  readonly slopbot?: BacklogSlopbotSettings | null;
}

export interface BacklogFigures {
  readonly waiting: number;
  readonly lastMergedAt: string | null;
}

export type BacklogReason = "backlog" | "dormant" | null;

export interface BacklogState {
  readonly judged: boolean;
  readonly figures: BacklogFigures | null;
  readonly daysSinceMerge: number | null;
  readonly reason: BacklogReason;
  readonly catchingUpUntil: string | null;
  readonly started: boolean;
  readonly wouldBeOut: boolean;
  readonly outOfRotation: boolean;
}

function isInstant(value: unknown): value is string {
  return (
    typeof value === "string"
    && isoInstant.test(value)
    && !Number.isNaN(Date.parse(value))
    && new Date(value).toISOString() === value
  );
}

// Stored merge-activity instants come in two shapes: observed_at is written
// with toISOString() (millis), last_merged_at may keep GitHub's mergedAt
// verbatim (whole seconds). Date.parse alone rolls a nonexistent calendar
// date such as 2026-02-30 over to 2 March, so a corrupt row could read as
// fresh or hide dormancy; the round-trip rejects it in either shape.
function isStoredInstant(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const millis = Date.parse(value);
  if (Number.isNaN(millis)) return false;
  if (isoInstant.test(value)) return new Date(millis).toISOString() === value;
  return isoSecond.test(value) && new Date(millis).toISOString() === `${value.slice(0, -1)}.000Z`;
}

function configuredMonthlyCapMinor(project: BacklogProjectManifest | null | undefined, nowMs: number): string | undefined {
  const reward = project?.reward;
  if (reward === undefined || reward === null) return undefined;
  const month = new Date(nowMs).toISOString().slice(0, 7);
  return reward.cycleCaps?.find((cap) => cap.cycleId === month)?.monthlyCapMinor ?? reward.monthlyCapMinor;
}

export function securityOnly(project: BacklogProjectManifest | null | undefined, nowMs: number): boolean {
  const program = project?.securityBounty;
  return (
    program !== undefined
    && program !== null
    && (program.rewardMode === "bounty-only" || configuredMonthlyCapMinor(project, nowMs) === "0")
  );
}

export function backlogJudged(project: BacklogProjectManifest | null | undefined, nowMs: number): boolean {
  return (
    project !== undefined
    && project !== null
    && project.status === "active"
    && project.listingTier !== "retired"
    && project.reward?.kind === "monthly-pool"
    && !securityOnly(project, nowMs)
  );
}

export function backlogRuleStarted(nowMs: number): boolean {
  return nowMs >= ruleFromMs;
}

export function backlogFigures(rows: ReadonlyArray<BacklogCountRow> | undefined, nowMs: number): BacklogFigures | null {
  if (rows === undefined) return null;
  let waiting = 0;
  let lastMergedAt: string | null = null;
  let fresh = false;
  for (const row of rows) {
    if (!isStoredInstant(row.observedAt)) continue;
    const observed = Date.parse(row.observedAt);
    if (
      nowMs - observed > intakeCountMaxAgeMs
      || row.waitingOutside === null
      || !Number.isSafeInteger(row.waitingOutside)
      || row.waitingOutside < 0
    ) continue;
    fresh = true;
    waiting += row.waitingOutside;
    const merged = row.lastMergedAt;
    if (
      merged !== null
      && isStoredInstant(merged)
      && (lastMergedAt === null || Date.parse(merged) > Date.parse(lastMergedAt))
    ) {
      lastMergedAt = merged;
    }
  }
  return fresh ? { waiting, lastMergedAt } : null;
}

export function catchUpEnd(project: BacklogProjectManifest | null | undefined, nowMs: number): string | null {
  const until = project?.slopbot?.catchUpUntil;
  return isInstant(until) && Date.parse(until) > nowMs ? until : null;
}

function daysSince(iso: string | null, nowMs: number): number | null {
  return iso === null ? null : Math.floor((nowMs - Date.parse(iso)) / dayMs);
}

function syntheticRead(figures: BacklogFigures, sinceMerge: number | null): { readonly read: BacklogRead; readonly now: number } {
  const now = sinceMerge !== null && sinceMerge >= 0 ? sinceMerge * 24 + 1 : dormantHours + 1;
  const lastMergedAt = sinceMerge === null ? 0 : sinceMerge < 0 ? now : 1;
  return { read: { read: true, waiting: figures.waiting, lastMergedAt, observedAt: now }, now };
}

export function backlogState(project: BacklogProjectManifest | null | undefined, rows: ReadonlyArray<BacklogCountRow> | undefined, nowMs: number): BacklogState {
  const judged = backlogJudged(project, nowMs);
  const figures = judged ? backlogFigures(rows, nowMs) : null;
  const sinceMerge = figures === null ? null : daysSince(figures.lastMergedAt, nowMs);
  let reason: BacklogReason = null;
  if (figures !== null) {
    const { read, now } = syntheticRead(figures, sinceMerge);
    if (overLimitHeld([read], now)) reason = "backlog";
    else if (dormantHeld([read], now)) reason = "dormant";
  }
  const catchingUpUntil = judged ? catchUpEnd(project, nowMs) : null;
  const wouldBeOut = reason !== null && catchingUpUntil === null;
  const started = backlogRuleStarted(nowMs);
  return {
    judged,
    figures,
    daysSinceMerge: sinceMerge,
    reason,
    catchingUpUntil,
    started,
    wouldBeOut,
    outOfRotation: wouldBeOut && started,
  };
}

export function dormancyNear(state: BacklogState): boolean {
  if (!state.judged || state.reason !== null || state.catchingUpUntil !== null || state.figures === null) return false;
  const { read, now } = syntheticRead(state.figures, state.daysSinceMerge);
  return dormantWarningDue([read], now);
}

function pullRequests(count: number): string {
  return count === 1 ? "1 outside pull request" : `${count} outside pull requests`;
}

function reasonText(state: BacklogState): string {
  const waiting = state.figures?.waiting ?? 0;
  return state.reason === "backlog"
    ? `${pullRequests(waiting)} have waited a week or more for a maintainer`
    : `no pull request has been merged in ${dormantAfterDays} days while outside pull requests wait`;
}

const sloperatorHint = " Sloperator can review, merge or close pull requests for you under your own rules: https://app.slop.cash";

export function backlogPreviewDetail(state: BacklogState): string {
  return `From 1 December 2026, a project with ${backlogWaitingLimit} or more outside pull requests waiting a week for a maintainer, or no merge in ${dormantAfterDays} days while outside pull requests wait, leaves the home page, /sponsors and agent discovery until that is fixed. Your project would leave today: ${reasonText(state)}. You can mark it as catching up on reviews for up to ${catchUpMaxDays} days from its settings.`;
}

export function backlogWarningDetail(state: BacklogState): string {
  return `No pull request has been merged in ${state.daysSinceMerge} days while outside pull requests wait. After ${dormantAfterDays} days the project leaves the home page, /sponsors and agent discovery until a maintainer merges. You can mark it as catching up on reviews for up to ${catchUpMaxDays} days from its settings.${sloperatorHint}`;
}

export function backlogOutDetail(state: BacklogState): string {
  return `Your project left the home page, /sponsors and agent discovery: ${reasonText(state)}. It returns by itself once ${
    state.reason === "backlog" ? `fewer than ${backlogWaitingLimit} wait` : "a maintainer merges"
  }. You can mark it as catching up on reviews for up to ${catchUpMaxDays} days from its settings. Accepted work still records points.${sloperatorHint}`;
}
