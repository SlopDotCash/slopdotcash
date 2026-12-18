// spec/frontend/projections.md, "Monthly and lifetime standings sum the same accepted-work history"; spec/frontend/projections.md, "A public ranking leaves out the owner accounts and ranks everyone else among themselves"; spec/points/journal.md, "Public totals are views of the latest revisions, with penalties bounded by the month's credit"
import { compareCodeUnits } from "@repo/points/client";
import { parsePeriod } from "@repo/settlement/kernels/calendar";
import type { StandingEntry } from "../../../gen/frontend__projections.ts";
import { publicStandings, standingsFor } from "../../projections/standings.ts";
import type { DatedAward } from "../../projections/profile.ts";

export interface JournalActor {
  readonly id: string;
  readonly login: string;
}

export interface JournalRow {
  readonly recordedAt: string;
  readonly award: {
    readonly key: string;
    readonly actor: JournalActor;
    readonly projectId: string;
    readonly category: string;
    readonly amount: number;
    readonly occurredAt: string;
    readonly sourceId?: string;
    readonly sourceUrl?: string;
    readonly workUnitId?: string;
    readonly provisional?: boolean;
  };
  readonly decision?: { readonly sourceId: string };
}

export interface JournalRows {
  readonly generatedAt: string;
  readonly collectedThrough?: string | null;
  readonly revisions: ReadonlyArray<JournalRow>;
}

export interface MemberHistory {
  readonly actor: JournalActor;
  readonly logins: ReadonlyArray<string>;
  readonly awards: ReadonlyArray<DatedAward>;
}

export interface StandingHistory {
  readonly members: ReadonlyArray<MemberHistory>;
  readonly entries: ReadonlyArray<StandingEntry>;
  readonly collectedThrough: string | null;
}

export interface StandingRow {
  readonly rank: number;
  readonly actor: JournalActor;
  readonly points: number;
}

export type Period = "month" | "lifetime";

const penalty = "slopbot-penalty";
const acceptedWork = new Set(["merged-pull-request", "trace-doubling", "resolved-issue", "material-test-change", "substantive-review", "evaluated-contribution"]);

/** @throws {never} */
function counted(row: JournalRow): boolean {
  return row.award.amount === 0 ? row.decision?.sourceId.startsWith("value:") === true : row.award.category !== penalty;
}

const reviewPath = /^\/([^/]+)\/([^/]+)\/pull\/([1-9][0-9]*)$/iu;
const reviewFragment = /^#(?:pullrequestreview-|discussion_r)[0-9]+$/u;

/** @throws {never} */
function reviewIdentity(url: string | undefined): string | undefined {
  if (url === undefined) return undefined;
  const parsed = URL.parse(url);
  if (parsed === null || parsed.protocol !== "https:" || parsed.hostname.toLowerCase() !== "github.com" || parsed.username !== "" || parsed.password !== "" || parsed.port !== "" || parsed.search !== "") return undefined;
  const path = reviewPath.exec(parsed.pathname);
  if (path === null || !reviewFragment.test(parsed.hash.toLowerCase())) return undefined;
  return `${`${path[1]}/${path[2]}`.toLowerCase()}/pull/${path[3]}`;
}

/** @throws {never} */
function sourceOf(row: JournalRow): string {
  const { category, key, sourceId, sourceUrl } = row.award;
  if (category !== "substantive-review" && category !== "evaluated-contribution") return sourceId ?? key;
  const identity = reviewIdentity(sourceUrl);
  if (identity !== undefined) return `review\0${identity}`;
  return category === "substantive-review" ? `review\0${(sourceUrl ?? sourceId ?? key).split("#")[0] ?? ""}` : `evaluated\0${key}`;
}

/** @throws {never} */
function groupUnitOf(row: JournalRow): string {
  const { category, provisional, workUnitId, sourceId, key } = row.award;
  if (category === "substantive-review" && provisional !== true) return sourceOf(row);
  return workUnitId ?? sourceId ?? key;
}

/** @throws {RangeError} */
function countedKeys(rows: ReadonlyArray<JournalRow>, firstKeyAt: ReadonlyMap<string, number>): ReadonlySet<string> {
  const evaluatedSources = new Set<string>();
  for (const row of rows) {
    if (row.award.category === "evaluated-contribution" && row.award.amount > 0) evaluatedSources.add(`${row.award.actor.id}\0${sourceOf(row)}`);
  }
  const earned = rows.filter(
    (row) => row.award.category !== penalty && row.award.amount > 0 && !(row.award.category === "substantive-review" && evaluatedSources.has(`${row.award.actor.id}\0${sourceOf(row)}`)),
  );
  const beats = (left: JournalRow, right: JournalRow): boolean => {
    if (left.award.amount !== right.award.amount) return left.award.amount > right.award.amount;
    if (left.award.occurredAt !== right.award.occurredAt) return left.award.occurredAt < right.award.occurredAt;
    const leftSource = sourceOf(left);
    const rightSource = sourceOf(right);
    if (leftSource !== rightSource) return leftSource < rightSource;
    return (firstKeyAt.get(left.award.key) ?? 0) < (firstKeyAt.get(right.award.key) ?? 0);
  };
  const winners = new Map<string, JournalRow>();
  for (const row of earned) {
    const { actor, projectId, category } = row.award;
    const valueMonth = row.decision?.sourceId.startsWith("value:") === true ? periodOf(row.award.occurredAt) : -1;
    const group = `${actor.id}\0${projectId}\0${category}\0${valueMonth}\0${groupUnitOf(row)}`;
    const winner = winners.get(group);
    if (winner === undefined || beats(row, winner)) winners.set(group, row);
  }
  return new Set([...winners.values()].map((row) => row.award.key));
}

/** @throws {RangeError} */
function periodOf(occurredAt: string): number {
  const period = parsePeriod(occurredAt.slice(0, 7));
  if (period === undefined) throw new RangeError(`Invalid contribution period: ${occurredAt}`);
  return period;
}

/** @throws {RangeError} */
function exact(points: number): number {
  if (!Number.isSafeInteger(points)) throw new RangeError("Points total overflow");
  return points;
}

/** @throws {never} */
function boundedDebit(credit: number, requested: number): number {
  return credit <= 0 ? 0 : requested < credit ? requested : credit;
}

/** @throws {RangeError} */
export function compareDatedAwards(left: DatedAward, right: DatedAward): number {
  const delta = Date.parse(right.occurredAt) - Date.parse(left.occurredAt);
  return Number.isFinite(delta) && delta !== 0 ? delta : compareCodeUnits(right.occurredAt, left.occurredAt);
}

export function compareStandingRows(left: { readonly points: number; readonly actor: JournalActor }, right: { readonly points: number; readonly actor: JournalActor }): number {
  return right.points - left.points || compareCodeUnits(left.actor.id, right.actor.id);
}

export function standingHistory(journal: JournalRows, projectId?: string): StandingHistory {
  const latest = new Map<string, JournalRow>();
  for (const row of journal.revisions) latest.set(row.award.key, row);
  const named = new Map<string, JournalRow>();
  const logins = new Map<string, Set<string>>();
  for (const row of journal.revisions) {
    logins.set(row.award.actor.id, (logins.get(row.award.actor.id) ?? new Set<string>()).add(row.award.actor.login));
    if (row.award.category === penalty) continue;
    const prior = named.get(row.award.actor.id);
    if (prior === undefined || row.recordedAt >= prior.recordedAt) named.set(row.award.actor.id, row);
  }
  const rows = [...latest.values()].filter((row) => projectId === undefined || row.award.projectId === projectId);
  const firstKeyAt = new Map<string, number>();
  journal.revisions.forEach((row, index) => {
    if (!firstKeyAt.has(row.award.key)) firstKeyAt.set(row.award.key, index);
  });
  const countedAwardKeys = countedKeys(rows, firstKeyAt);
  const numbers = new Map<string, number>();
  const awards = new Map<string, DatedAward[]>();
  const credits = new Map<string, { readonly actorId: string; readonly period: number; earned: number; credit: number; requested: number }>();
  for (const row of rows) {
    const { actor, projectId: project, category, amount, occurredAt } = row.award;
    if (counted(row) && !numbers.has(actor.id)) numbers.set(actor.id, numbers.size);
    const period = periodOf(occurredAt);
    const key = `${actor.id}\0${project}\0${period}`;
    const bucket = credits.get(key) ?? { actorId: actor.id, period, earned: 0, credit: 0, requested: 0 };
    if (category === penalty) bucket.requested = exact(bucket.requested - amount);
    else if (acceptedWork.has(category) && countedAwardKeys.has(row.award.key)) bucket.earned = exact(bucket.earned + amount);
    if (acceptedWork.has(category) && countedAwardKeys.has(row.award.key)) bucket.credit = exact(bucket.credit + amount);
    credits.set(key, bucket);
    if (amount !== 0 && (category === penalty || countedAwardKeys.has(row.award.key))) awards.set(actor.id, [...(awards.get(actor.id) ?? []), { occurredAt, amount }]);
  }
  const entries = new Map<string, StandingEntry>();
  for (const bucket of credits.values()) {
    const actor = numbers.get(bucket.actorId);
    if (actor === undefined) continue;
    const points = exact(bucket.earned - boundedDebit(bucket.credit, bucket.requested));
    const slot = `${actor}\0${bucket.period}`;
    entries.set(slot, { actor, period: bucket.period, points: exact((entries.get(slot)?.points ?? 0) + points) });
  }
  const members = [...numbers.keys()].map((id) => ({
    actor: named.get(id)?.award.actor ?? rows.find((row) => row.award.actor.id === id)?.award.actor ?? { id, login: "" },
    logins: [...(logins.get(id) ?? [])],
    awards: [...(awards.get(id) ?? [])].sort(compareDatedAwards),
  }));
  return { members, entries: [...entries.values()], collectedThrough: journal.collectedThrough ?? null };
}

/** @throws {RangeError} */
export function currentPeriod(nowMs: number): number {
  return periodOf(new Date(nowMs).toISOString());
}

/** @throws {RangeError} */
export function standingRows(history: StandingHistory, period: Period, nowMs: number): ReadonlyArray<StandingRow & { readonly logins: ReadonlyArray<string> }> {
  const rows = standingsFor(history.entries, period === "lifetime" ? 0 : currentPeriod(nowMs))
    .flatMap((standing) => {
      const member = history.members[standing.actor];
      return member === undefined ? [] : [{ rank: standing.rank, actor: member.actor, logins: member.logins, points: standing.points }];
    })
    .sort(compareStandingRows);
  return publicStandings(rows, (row) => row.logins);
}

export interface SummaryContributor {
  readonly actor: JournalActor;
  readonly total: number;
}

/** @throws {never} */
export function summaryHistory(contributors: ReadonlyArray<SummaryContributor>): StandingHistory {
  return {
    members: contributors.map(({ actor }) => ({ actor, logins: [actor.login], awards: [] })),
    entries: contributors.map(({ total }, actor) => ({ actor, period: 0, points: total })),
    collectedThrough: null,
  };
}

/** @throws {never} */
export function matching<T>(rows: ReadonlyArray<T>, query: string, loginOf: (row: T) => string): ReadonlyArray<T> {
  const wanted = query.toLowerCase();
  return rows.filter((row) => loginOf(row).toLowerCase().includes(wanted));
}
