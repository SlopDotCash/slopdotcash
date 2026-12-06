// spec/frontend/projections.md, "The merge line stays hidden until a repository is read, and a failed read shows its date"; spec/frontend/views.md, "Who-builds counts come only from the committed 2026-09-17 snapshot pinned by its digest"; spec/frontend/views.md, "Model outcome statistics aggregate self-reported identities against accepted outcomes and never change a score"; spec/frontend/views.md, "Merge rate tables count opened, merged and closed pull requests per model and per client for a chosen month and hide rows below the sample minimum"
import { isUnavailableModelIdentifier } from "@repo/contributor/client";
import { type LeaderboardSnapshot, type ModelAttribution, pointsOf, type ScoreEvent } from "@repo/points/client";
import { Schema } from "effect";
// eslint-disable-next-line boundaries/no-unknown-dependencies -- frozen repository data snapshot bundled via Vite ?raw
import whoBuildsText from "../../../../data/who-builds/2026-09-17/snapshot.json?raw";
import { type MergeRow, mergeLine } from "../../gen/frontend__projections.ts";
import { decidedPulls, declarationCounts, mergeRateBps, minOutcomeSample, outcomeRowShown, selectedOutcomeMonth } from "../../gen/frontend__views.ts";
import { type ModelIdentityKey, modelIdentityKey } from "./modelIdentity.ts";

export { whoBuildsText };

export interface MergeActivityRow {
  readonly repository: string;
  readonly observedAt: string;
  readonly lastAttemptFailed: boolean;
  readonly lastMergedAt: string | null;
  readonly waitingOutside: number;
  readonly waitingCapped: boolean;
  readonly mergedOutsideLast30Days: number;
  readonly medianHoursToMerge: number | null;
}

const dayMs = 86_400_000;

const unavailableModel = (value: string): boolean => isUnavailableModelIdentifier(value);

/** @throws {never} */
function instant(iso: string): number {
  const millis = Date.parse(iso);
  return Number.isSafeInteger(millis) && millis > 0 ? millis : -1;
}

/** @throws {never} */
function counted(value: number): number {
  return Number.isSafeInteger(value) && value >= 0 ? value : -1;
}

/** @throws {never} */
export function mergeRowOf(row: MergeActivityRow): MergeRow {
  const median = row.medianHoursToMerge;
  return {
    present: true,
    observedAt: instant(row.observedAt),
    lastAttemptFailed: row.lastAttemptFailed,
    lastMergedAt: row.lastMergedAt === null ? 0 : instant(row.lastMergedAt),
    waitingOutside: counted(row.waitingOutside),
    mergedOutside30d: counted(row.mergedOutsideLast30Days),
    medianDoubled: median === null ? -1 : Number.isFinite(median) && median >= 0 ? Math.round(median * 2) : -2,
  };
}

interface ReadRow {
  readonly row: MergeActivityRow;
  readonly stale: boolean;
}

/** @throws {never} */
function readRows(rows: ReadonlyArray<MergeActivityRow> | undefined): ReadonlyArray<ReadRow> {
  return (rows ?? []).flatMap((row): ReadRow[] => {
    const line = mergeLine(mergeRowOf(row));
    return line.tag === "MergeCurrent" ? [{ row, stale: false }] : line.tag === "MergeStale" ? [{ row, stale: true }] : [];
  });
}

/** @throws {never} */
function ago(iso: string, nowMs: number): string {
  const days = Math.floor((nowMs - Date.parse(iso)) / dayMs);
  if (days <= 0) return "today";
  return days === 1 ? "1 day ago" : `${days} days ago`;
}

/** @throws {never} */
function duration(hours: number): string {
  if (hours < 1) return "under an hour";
  if (hours < 48) {
    const rounded = Math.round(hours);
    return rounded === 1 ? "1 hour" : `${rounded} hours`;
  }
  return `${Math.round(hours / 24)} days`;
}

/** @throws {RangeError} */
function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

interface MergeSummary {
  readonly last: string | null;
  readonly waiting: number;
  readonly capped: boolean;
  readonly observed: string;
  readonly busiest: MergeActivityRow;
  readonly stale: boolean;
}

/** @throws {never} */
function summary(rows: ReadonlyArray<ReadRow>): MergeSummary | undefined {
  const [first, ...rest] = rows;
  if (first === undefined) return undefined;
  return rest.reduce<MergeSummary>((found, { row, stale }) => ({
    last: row.lastMergedAt !== null && (found.last === null || row.lastMergedAt > found.last) ? row.lastMergedAt : found.last,
    waiting: found.waiting + row.waitingOutside,
    capped: found.capped || row.waitingCapped,
    observed: row.observedAt < found.observed ? row.observedAt : found.observed,
    busiest: row.mergedOutsideLast30Days > found.busiest.mergedOutsideLast30Days ? row : found.busiest,
    stale: found.stale || stale,
  }), { last: first.row.lastMergedAt, waiting: first.row.waitingOutside, capped: first.row.waitingCapped, observed: first.row.observedAt, busiest: first.row, stale: first.stale });
}

/** @throws {never} */
function median(found: MergeSummary): number | undefined {
  const hours = found.busiest.medianHoursToMerge;
  return hours === null || found.busiest.mergedOutsideLast30Days === 0 ? undefined : hours;
}

/** @throws {RangeError} */
export function mergeActivityLine(rows: ReadonlyArray<MergeActivityRow> | undefined, nowMs: number): string | null {
  const found = summary(readRows(rows));
  if (found === undefined) return null;
  const hours = median(found);
  const parts = [
    found.last !== null ? `last merge ${ago(found.last, nowMs)}` : "no merge found",
    found.waiting === 0
      ? "no outside pull request waiting 7+ days"
      : `${found.waiting}${found.capped ? "+" : ""} outside pull ${found.waiting === 1 && !found.capped ? "request" : "requests"} waiting 7+ days for a maintainer`,
    hours === undefined ? "no outside pull request merged in 30 days" : `outside pull requests merged in a median ${duration(hours)} (30 days)`,
    `checked ${shortDate(found.observed)}`,
  ];
  return `Merging: ${parts.join(" · ")}`;
}

/** @throws {RangeError} */
export function mergeActivityCardLine(rows: ReadonlyArray<MergeActivityRow> | undefined, nowMs: number): string | null {
  const found = summary(readRows(rows));
  if (found === undefined) return null;
  const hours = median(found);
  const parts = [
    found.last !== null ? `Last merge ${ago(found.last, nowMs)}` : "No merge found",
    `${found.waiting}${found.capped ? "+" : ""} outside ${found.waiting === 1 && !found.capped ? "PR" : "PRs"} waiting 7+ days`,
    ...hours === undefined ? [] : [`median merge ${duration(hours)}`],
    ...found.stale ? [`checked ${shortDate(found.observed)}`] : [],
  ];
  return parts.join(" · ");
}

const Cohort = Schema.Struct({ name: Schema.String, size: Schema.Number, classifiable: Schema.Number, aiPrimary: Schema.Number, aiExternalPr: Schema.Number });
const Focus = Schema.Struct({ area: Schema.String, repos: Schema.Number, prs: Schema.Number, contributors: Schema.Number, primaryContributors: Schema.Number });
const Repository = Schema.Struct({ repo: Schema.String, prs: Schema.Number, contributors: Schema.Number, stars: Schema.Number });
const WhoBuilds = Schema.Struct({
  generatedAt: Schema.String,
  leaderboardGeneratedAt: Schema.String,
  window: Schema.Struct({ days: Schema.Number, from: Schema.String, to: Schema.String }),
  ruleVersion: Schema.String,
  contributors: Schema.Number,
  noFootprint: Schema.Number,
  unclassifiable: Schema.Number,
  externalRepos: Schema.Number,
  externalReposExMass: Schema.Number,
  externalPrsExMass: Schema.Number,
  contributorsWithExternal: Schema.Number,
  aiRepoMedianStars: Schema.Number,
  aiRepoShareUnder10: Schema.Number,
  cohorts: Schema.Array(Cohort),
  focus: Schema.Array(Focus),
  topAi: Schema.Array(Schema.Struct({ ...Repository.fields, desc: Schema.String })),
  recognizable: Schema.Array(Repository),
  topOther: Schema.Array(Schema.Struct({ repo: Schema.String, prs: Schema.Number, area: Schema.String, stars: Schema.Number, desc: Schema.String })),
  massAccounts: Schema.Array(Schema.Struct({ login: Schema.String, prs: Schema.Number, repos: Schema.Number })),
});

type WhoBuildsRecord = typeof WhoBuilds.Type;
type WhoBuildsCohort = typeof Cohort.Type;

export type WhoBuildsSnapshot = Omit<WhoBuildsRecord, "cohorts"> & { readonly cohorts: readonly [WhoBuildsCohort, ...WhoBuildsCohort[]] };

const isWhoBuilds = Schema.is(WhoBuilds);

/** @throws {never} */
function parsed(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** @throws {never} */
export function whoBuildsSnapshotOf(text: string): WhoBuildsSnapshot | undefined {
  const value = parsed(text);
  if (!isWhoBuilds(value)) return undefined;
  const [first, ...rest] = value.cohorts;
  return first === undefined ? undefined : { ...value, cohorts: [first, ...rest] };
}

export interface RepositoryLabel {
  readonly displayName: string;
  readonly description: string | null;
  readonly projectId: string | null;
  readonly projectName: string | null;
}

export interface RepositoryFootprint extends RepositoryLabel {
  readonly repositoryId: string;
  readonly events: number;
  readonly share: number;
}

export interface WhoBuildsSummary {
  readonly windowDays: number;
  readonly contributors: number;
  readonly scoredEvents: number;
  readonly repositories: ReadonlyArray<RepositoryFootprint>;
}

/** @throws {never} */
export function summarizeWhoBuilds(snapshot: Pick<LeaderboardSnapshot, "ledger" | "leaders" | "window">, describe: (repositoryId: string) => RepositoryLabel | undefined): WhoBuildsSummary {
  const counts = new Map<string, number>();
  for (const event of snapshot.ledger) counts.set(event.repository, (counts.get(event.repository) ?? 0) + 1);
  const scoredEvents = snapshot.ledger.length;
  const repositories = [...counts.entries()]
    .map(([repositoryId, events]) => ({
      repositoryId,
      ...describe(repositoryId) ?? { displayName: repositoryId, description: null, projectId: null, projectName: null },
      events,
      share: scoredEvents > 0 ? events / scoredEvents : 0,
    }))
    .sort((left, right) => right.events - left.events || left.repositoryId.localeCompare(right.repositoryId));
  return { windowDays: snapshot.window.days, contributors: snapshot.leaders.length, scoredEvents, repositories };
}

export interface ModelOutcomeRow {
  readonly key: string;
  readonly provider: string;
  readonly model: string;
  readonly declarations: number;
  readonly signedDeclarations: number;
  readonly contributors: number;
  readonly openedPullRequests: number;
  readonly mergedPullRequests: number;
  readonly closedPullRequests: number;
  readonly decidedPullRequests: number;
  readonly mergeRate: number | null;
  readonly meetsMinimumSample: boolean;
  readonly signedPullRequests: number;
  readonly pullRequestPoints: number;
  readonly acceptedReviews: number;
  readonly reviewPoints: number;
  readonly topContributorShare: number | null;
  readonly topContributorOutcomes: number;
  readonly declaredAs: ReadonlyArray<{ readonly identifier: string; readonly count: number }>;
}

export interface ClientOutcomeRow {
  readonly client: string;
  readonly declarations: number;
  readonly signedRuns: number;
  readonly contributors: number;
  readonly openedPullRequests: number;
  readonly mergedPullRequests: number;
  readonly closedPullRequests: number;
  readonly decidedPullRequests: number;
  readonly mergeRate: number | null;
  readonly meetsMinimumSample: boolean;
  readonly pullRequestPoints: number;
  readonly models: ReadonlyArray<{ readonly key: string; readonly count: number }>;
  readonly medianOutputTokens: number | null;
  readonly runsWithExactUsage: number;
}

export interface ModelOutcomeTotals {
  declarations: number;
  declarationsWithoutExactModel: number;
  signedDeclarations: number;
  declaringContributors: number;
  signedContributors: number;
  distinctModels: number;
  distinctDeclaredIdentifiers: number;
  distinctClients: number;
  openedPullRequests: number;
  mergedPullRequests: number;
  closedPullRequests: number;
  openedPullRequestsWithModel: number;
  mergedPullRequestsWithModel: number;
  closedPullRequestsWithModel: number;
  mergedPullRequestsWithSignedRun: number;
  pullRequestPoints: number;
  pullRequestPointsWithModel: number;
  acceptedReviews: number;
  acceptedReviewsWithModel: number;
}

export interface ModelOutcomeSummary {
  readonly month: string | null;
  readonly availableMonths: ReadonlyArray<string>;
  readonly minimumSample: number;
  readonly totals: ModelOutcomeTotals;
  readonly models: ReadonlyArray<ModelOutcomeRow>;
  readonly clients: ReadonlyArray<ClientOutcomeRow>;
  readonly eligibleModels: ReadonlyArray<ModelOutcomeRow>;
  readonly eligibleClients: ReadonlyArray<ClientOutcomeRow>;
}

export interface OutcomeRateRow {
  readonly name: string;
  readonly opened: number;
  readonly merged: number;
  readonly closed: number;
  readonly decided: number;
  readonly mergeRate: number | null;
}

export interface MonthlyOutcomeRates {
  readonly month: string;
  readonly models: ReadonlyArray<OutcomeRateRow>;
  readonly clients: ReadonlyArray<OutcomeRateRow>;
  readonly openedPullRequests: number;
  readonly mergedPullRequests: number;
  readonly closedPullRequests: number;
}

type ModelOutcomeSnapshot = Pick<LeaderboardSnapshot, "attributions" | "ledger"> &
  Partial<Pick<LeaderboardSnapshot, "pullRequestOutcomes" | "workQueue">>;

interface ModelOutcomeOptions {
  readonly month?: string;
}

interface ModelBucket {
  declarations: number;
  signedDeclarations: number;
  readonly contributors: Set<string>;
  readonly openedPullRequests: Set<string>;
  readonly mergedPullRequests: Set<string>;
  readonly closedPullRequests: Set<string>;
  readonly signedPullRequests: Set<string>;
  pullRequestPoints: number;
  acceptedReviews: number;
  reviewPoints: number;
  readonly outcomesByActor: Map<string, number>;
  readonly declaredAs: Map<string, number>;
}

interface ClientBucket {
  declarations: number;
  signedRuns: number;
  readonly contributors: Set<string>;
  readonly openedPullRequests: Set<string>;
  readonly mergedPullRequests: Set<string>;
  readonly closedPullRequests: Set<string>;
  pullRequestPoints: number;
  readonly models: Map<string, number>;
  readonly outputTokens: number[];
}

const monthPattern = /^\d{4}-\d{2}$/u;

/** @throws {never} */
function newModelBucket(): ModelBucket {
  return { declarations: 0, signedDeclarations: 0, contributors: new Set(), openedPullRequests: new Set(), mergedPullRequests: new Set(), closedPullRequests: new Set(), signedPullRequests: new Set(), pullRequestPoints: 0, acceptedReviews: 0, reviewPoints: 0, outcomesByActor: new Map(), declaredAs: new Map() };
}

/** @throws {never} */
function newClientBucket(): ClientBucket {
  return { declarations: 0, signedRuns: 0, contributors: new Set(), openedPullRequests: new Set(), mergedPullRequests: new Set(), closedPullRequests: new Set(), pullRequestPoints: 0, models: new Map(), outputTokens: [] };
}

/** @throws {never} */
function middle(values: ReadonlyArray<number>): number | null {
  const sorted = [...values].sort((left, right) => left - right);
  const half = Math.floor(sorted.length / 2);
  const upper = sorted[half];
  const lower = sorted[half - 1];
  if (upper === undefined) return null;
  return sorted.length % 2 === 1 || lower === undefined ? upper : (lower + upper) / 2;
}

/** @throws {never} */
function increment(map: Map<string, number>, key: string, by = 1): void {
  map.set(key, (map.get(key) ?? 0) + by);
}

/** @throws {never} */
function sortedEntries(map: ReadonlyMap<string, number>): ReadonlyArray<readonly [string, number]> {
  return [...map.entries()].sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]));
}

/** @throws {never} */
function bucketOf<T>(map: Map<string, T>, key: string, create: () => T): T {
  const existing = map.get(key);
  if (existing !== undefined) return existing;
  const created = create();
  map.set(key, created);
  return created;
}

/** @throws {never} */
function normalizedClient(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim().toLowerCase();
  return trimmed === "" ? null : trimmed;
}

/** @throws {never} */
function clientOf(attribution: ModelAttribution): string | null {
  return normalizedClient(attribution.client ?? attribution.run?.client);
}

/** @throws {never} */
function monthOfIso(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const month = iso.slice(0, 7);
  return monthPattern.test(month) ? month : null;
}

/** @throws {never} */
function parseExactModelKey(identifier: string): ModelIdentityKey | null {
  const separator = identifier.indexOf("/");
  if (separator <= 0) return null;
  const provider = identifier.slice(0, separator);
  const model = identifier.slice(separator + 1);
  if (unavailableModel(model)) return null;
  return modelIdentityKey(provider, model);
}

/** @throws {never} */
function availableMonthsOf(snapshot: ModelOutcomeSnapshot): ReadonlyArray<string> {
  const months = new Set<string>();
  const record = (iso: string | null | undefined) => {
    const month = monthOfIso(iso);
    if (month !== null) months.add(month);
  };
  if (snapshot.pullRequestOutcomes !== undefined) {
    for (const pull of snapshot.pullRequestOutcomes) record(pull.outcomeAt ?? pull.openedAt);
  } else {
    for (const event of snapshot.ledger) {
      if (event.category === "merged-pull-request") record(event.occurredAt);
    }
    for (const item of snapshot.workQueue?.pullRequests ?? []) record(item.createdAt);
  }
  return [...months].sort((left, right) => right.localeCompare(left));
}

/** @throws {never} */
function eventPoints(event: Pick<ScoreEvent, "points" | "scoreThirds">): number {
  return pointsOf(event.scoreThirds ?? event.points * 3);
}

/** @throws {never} */
function buildModelRows(models: ReadonlyMap<string, ModelBucket>): ModelOutcomeRow[] {
  return [...models.entries()]
    .map(([key, bucket]) => {
      const outcomes = [...bucket.outcomesByActor.values()].reduce((sum, value) => sum + value, 0);
      const top = Math.max(0, ...bucket.outcomesByActor.values());
      const separator = key.indexOf("/");
      const outcome = { opened: bucket.openedPullRequests.size, merged: bucket.mergedPullRequests.size, closed: bucket.closedPullRequests.size };
      const decidedPullRequests = decidedPulls(outcome);
      const rateBps = mergeRateBps(outcome);
      return {
        key,
        provider: key.slice(0, separator),
        model: key.slice(separator + 1),
        declarations: bucket.declarations,
        signedDeclarations: bucket.signedDeclarations,
        contributors: bucket.contributors.size,
        openedPullRequests: outcome.opened,
        mergedPullRequests: outcome.merged,
        closedPullRequests: outcome.closed,
        decidedPullRequests,
        mergeRate: rateBps < 0 ? null : rateBps / 10_000,
        meetsMinimumSample: outcomeRowShown(outcome),
        signedPullRequests: bucket.signedPullRequests.size,
        pullRequestPoints: bucket.pullRequestPoints,
        acceptedReviews: bucket.acceptedReviews,
        reviewPoints: bucket.reviewPoints,
        topContributorShare: outcomes > 0 ? top / outcomes : null,
        topContributorOutcomes: top,
        declaredAs: sortedEntries(bucket.declaredAs).map(([identifier, count]) => ({ identifier, count })),
      };
    })
    .sort((left, right) => right.decidedPullRequests - left.decidedPullRequests || right.mergedPullRequests - left.mergedPullRequests || right.openedPullRequests - left.openedPullRequests || right.acceptedReviews - left.acceptedReviews || right.declarations - left.declarations || left.key.localeCompare(right.key));
}

/** @throws {never} */
function buildClientRows(clients: ReadonlyMap<string, ClientBucket>): ClientOutcomeRow[] {
  return [...clients.entries()]
    .map(([client, bucket]) => {
      const outcome = { opened: bucket.openedPullRequests.size, merged: bucket.mergedPullRequests.size, closed: bucket.closedPullRequests.size };
      const decidedPullRequests = decidedPulls(outcome);
      const rateBps = mergeRateBps(outcome);
      return {
        client,
        declarations: bucket.declarations,
        signedRuns: bucket.signedRuns,
        contributors: bucket.contributors.size,
        openedPullRequests: outcome.opened,
        mergedPullRequests: outcome.merged,
        closedPullRequests: outcome.closed,
        decidedPullRequests,
        mergeRate: rateBps < 0 ? null : rateBps / 10_000,
        meetsMinimumSample: outcomeRowShown(outcome),
        pullRequestPoints: bucket.pullRequestPoints,
        models: sortedEntries(bucket.models).map(([key, count]) => ({ key, count })),
        medianOutputTokens: middle(bucket.outputTokens),
        runsWithExactUsage: bucket.outputTokens.length,
      };
    })
    .sort((left, right) => right.decidedPullRequests - left.decidedPullRequests || right.mergedPullRequests - left.mergedPullRequests || right.openedPullRequests - left.openedPullRequests || right.signedRuns - left.signedRuns || left.client.localeCompare(right.client));
}

/** @throws {never} */
function recordPullRequestOutcomes(
  snapshot: ModelOutcomeSnapshot,
  inMonth: (iso: string | null | undefined) => boolean,
  models: Map<string, ModelBucket>,
  clients: Map<string, ClientBucket>,
  totals: ModelOutcomeTotals,
  sets: {
    readonly openedSources: Set<string>;
    readonly openedWithModel: Set<string>;
    readonly mergedSources: Set<string>;
    readonly mergedWithModel: Set<string>;
    readonly mergedWithSignedRun: Set<string>;
    readonly closedSources: Set<string>;
    readonly closedWithModel: Set<string>;
  },
): void {
  if (snapshot.pullRequestOutcomes !== undefined) {
    for (const pull of snapshot.pullRequestOutcomes) {
      if (!inMonth(pull.outcomeAt ?? pull.openedAt)) continue;
      const modelKeys = [...new Set(pull.models.flatMap((identifier) => {
        const parsedKey = parseExactModelKey(identifier);
        return parsedKey === null ? [] : [parsedKey.key];
      }))];
      const clientKeys = [...new Set(pull.clients.flatMap((client) => {
        const normalized = normalizedClient(client);
        return normalized === null ? [] : [normalized];
      }))];
      sets.openedSources.add(pull.id);
      if (pull.state === "merged") sets.mergedSources.add(pull.id);
      else if (pull.state === "closed") sets.closedSources.add(pull.id);
      if (modelKeys.length > 0) {
        sets.openedWithModel.add(pull.id);
        if (pull.state === "merged") {
          sets.mergedWithModel.add(pull.id);
          if (pull.signed) sets.mergedWithSignedRun.add(pull.id);
        } else if (pull.state === "closed") {
          sets.closedWithModel.add(pull.id);
        }
      }
      for (const key of modelKeys) {
        const bucket = bucketOf(models, key, newModelBucket);
        bucket.openedPullRequests.add(pull.id);
        if (pull.state === "merged") {
          bucket.mergedPullRequests.add(pull.id);
          if (pull.signed) bucket.signedPullRequests.add(pull.id);
        } else if (pull.state === "closed") {
          bucket.closedPullRequests.add(pull.id);
        }
        if (pull.actorId) bucket.contributors.add(pull.actorId);
      }
      for (const client of clientKeys) {
        const bucket = bucketOf(clients, client, newClientBucket);
        bucket.openedPullRequests.add(pull.id);
        if (pull.state === "merged") bucket.mergedPullRequests.add(pull.id);
        else if (pull.state === "closed") bucket.closedPullRequests.add(pull.id);
        if (pull.actorId) bucket.contributors.add(pull.actorId);
      }
    }
    totals.openedPullRequests = sets.openedSources.size;
    totals.mergedPullRequests = sets.mergedSources.size;
    totals.closedPullRequests = sets.closedSources.size;
    totals.openedPullRequestsWithModel = sets.openedWithModel.size;
    totals.mergedPullRequestsWithModel = sets.mergedWithModel.size;
    totals.closedPullRequestsWithModel = sets.closedWithModel.size;
    totals.mergedPullRequestsWithSignedRun = sets.mergedWithSignedRun.size;
    return;
  }
  for (const item of snapshot.workQueue?.pullRequests ?? []) {
    if (!inMonth(item.createdAt) || sets.openedSources.has(item.id)) continue;
    sets.openedSources.add(item.id);
    const modelKeys = [...new Set(item.model.identifiers.flatMap((identifier) => {
      const parsedKey = parseExactModelKey(identifier);
      return parsedKey === null ? [] : [parsedKey.key];
    }))];
    if (modelKeys.length > 0) sets.openedWithModel.add(item.id);
    for (const key of modelKeys) {
      const bucket = bucketOf(models, key, newModelBucket);
      bucket.openedPullRequests.add(item.id);
      if (item.author?.id) bucket.contributors.add(item.author.id);
    }
  }
  totals.openedPullRequests = sets.openedSources.size;
  totals.openedPullRequestsWithModel = sets.openedWithModel.size;
}

/** @throws {never} */
export function summarizeModelOutcomes(snapshot: ModelOutcomeSnapshot, options: ModelOutcomeOptions = {}): ModelOutcomeSummary {
  const availableMonths = availableMonthsOf(snapshot);
  const chosenMonth = options.month === undefined ? null : selectedOutcomeMonth([...availableMonths], options.month);
  const selectedMonth = chosenMonth === null || chosenMonth === "" ? null : chosenMonth;
  const inMonth = (iso: string | null | undefined): boolean => selectedMonth === null || monthOfIso(iso) === selectedMonth;
  const hasPullOutcomes = snapshot.pullRequestOutcomes !== undefined;
  const scopedLedger = snapshot.ledger.filter((event) => inMonth(event.occurredAt));
  const activeArtifacts = new Set(scopedLedger.filter((event) => event.category === "merged-pull-request").map((event) => event.source.id));
  const activeSources = new Set(scopedLedger.filter((event) => event.category === "substantive-review").map((event) => event.source.id));
  const scopedAttributions = selectedMonth === null
    ? snapshot.attributions
    : snapshot.attributions.filter((attribution) => activeArtifacts.has(attribution.artifactId) || activeSources.has(attribution.sourceId));

  const actorNumbers = new Map<string, number>();
  const actorNumber = (id: string | null | undefined) => {
    if (!id) return 0;
    const known = actorNumbers.get(id) ?? actorNumbers.size + 1;
    actorNumbers.set(id, known);
    return known;
  };
  const identities = new Map<ModelAttribution, ModelIdentityKey>();
  const bySource = new Map<string, ModelAttribution[]>();
  const byArtifact = new Map<string, ModelAttribution[]>();
  const models = new Map<string, ModelBucket>();
  const clients = new Map<string, ClientBucket>();
  const countedRuns = new Set<string>();
  const declaringContributors = new Set<string>();
  const signedContributors = new Set<string>();
  const declaredIdentifiers = new Set<string>();
  let declarationsWithoutExactModel = 0;

  for (const attribution of scopedAttributions) {
    const actorId = attribution.actor?.id ?? null;
    const client = clientOf(attribution);
    const run = attribution.run;
    let identity: ModelIdentityKey | undefined;
    if (unavailableModel(attribution.model)) {
      declarationsWithoutExactModel += 1;
    } else {
      identity = modelIdentityKey(attribution.provider, attribution.model);
      const declared = `${attribution.provider}/${attribution.model}`;
      identities.set(attribution, identity);
      bucketOf(bySource, attribution.sourceId, () => []).push(attribution);
      bucketOf(byArtifact, attribution.artifactId, () => []).push(attribution);
      declaredIdentifiers.add(declared);
      const bucket = bucketOf(models, identity.key, newModelBucket);
      bucket.declarations += 1;
      increment(bucket.declaredAs, declared);
      if (actorId) {
        bucket.contributors.add(actorId);
        declaringContributors.add(actorId);
      }
      if (run !== null) {
        bucket.signedDeclarations += 1;
        if (actorId) signedContributors.add(actorId);
      }
    }
    if (client === null) continue;
    const clientBucket = bucketOf(clients, client, newClientBucket);
    clientBucket.declarations += 1;
    if (actorId) clientBucket.contributors.add(actorId);
    if (identity !== undefined) increment(clientBucket.models, identity.key);
    if (run === null) continue;
    const runKey = `${run.devicePublicKey}:${run.runId}`;
    if (countedRuns.has(runKey)) continue;
    countedRuns.add(runKey);
    clientBucket.signedRuns += 1;
    if (run.usage.confidence === "exact") clientBucket.outputTokens.push(run.usage.outputTokens);
  }

  const totals: ModelOutcomeTotals = {
    declarations: scopedAttributions.length - declarationsWithoutExactModel,
    declarationsWithoutExactModel,
    signedDeclarations: scopedAttributions.filter((entry) => entry.run !== null).length,
    declaringContributors: declaringContributors.size,
    signedContributors: signedContributors.size,
    distinctModels: 0,
    distinctDeclaredIdentifiers: declaredIdentifiers.size,
    distinctClients: 0,
    openedPullRequests: 0,
    mergedPullRequests: 0,
    closedPullRequests: 0,
    openedPullRequestsWithModel: 0,
    mergedPullRequestsWithModel: 0,
    closedPullRequestsWithModel: 0,
    mergedPullRequestsWithSignedRun: 0,
    pullRequestPoints: 0,
    pullRequestPointsWithModel: 0,
    acceptedReviews: 0,
    acceptedReviewsWithModel: 0,
  };
  const openedSources = new Set<string>();
  const openedWithModel = new Set<string>();
  const mergedWithModel = new Set<string>();
  const mergedWithSignedRun = new Set<string>();
  const mergedSources = new Set<string>();
  const closedSources = new Set<string>();
  const closedWithModel = new Set<string>();

  const countOutcome = (event: ScoreEvent, pullRequest: boolean): void => {
    const candidates = (pullRequest ? byArtifact.get(event.source.id) : bySource.get(event.source.id)) ?? [];
    const outcomeActor = actorNumber(event.actor.id);
    const own = candidates.filter((attribution) => declarationCounts({ declarer: actorNumber(attribution.actor?.id), outcomeActor, exactModel: true }));
    const keys = [...new Set(own.flatMap((attribution) => {
      const key = identities.get(attribution)?.key;
      return key === undefined ? [] : [key];
    }))];
    if (keys.length === 0) return;
    const points = eventPoints(event);
    const share = points / keys.length;
    if (pullRequest) {
      if (!hasPullOutcomes) {
        openedWithModel.add(event.source.id);
        mergedWithModel.add(event.source.id);
        totals.openedPullRequestsWithModel = openedWithModel.size;
        totals.mergedPullRequestsWithModel = mergedWithModel.size;
        if (own.some((attribution) => attribution.run !== null)) {
          mergedWithSignedRun.add(event.source.id);
          totals.mergedPullRequestsWithSignedRun = mergedWithSignedRun.size;
        }
      }
      totals.pullRequestPointsWithModel += points;
    } else {
      totals.acceptedReviewsWithModel += 1;
    }
    for (const key of keys) {
      const bucket = models.get(key);
      if (bucket === undefined) continue;
      if (pullRequest) {
        if (!hasPullOutcomes) {
          bucket.openedPullRequests.add(event.source.id);
          bucket.mergedPullRequests.add(event.source.id);
          if (own.some((attribution) => attribution.run !== null && identities.get(attribution)?.key === key)) bucket.signedPullRequests.add(event.source.id);
        }
        bucket.pullRequestPoints += share;
      } else {
        bucket.acceptedReviews += 1;
        bucket.reviewPoints += share;
      }
      increment(bucket.outcomesByActor, event.actor.id);
    }
    if (!pullRequest) return;
    const clientKeys = [...new Set(own.flatMap((attribution) => {
      const client = clientOf(attribution);
      return client === null ? [] : [client];
    }))];
    for (const client of clientKeys) {
      const bucket = clients.get(client);
      if (bucket === undefined) continue;
      if (!hasPullOutcomes) {
        bucket.openedPullRequests.add(event.source.id);
        bucket.mergedPullRequests.add(event.source.id);
      }
      bucket.pullRequestPoints += points / clientKeys.length;
    }
  };

  for (const event of scopedLedger) {
    if (event.category === "merged-pull-request") {
      if (!hasPullOutcomes) {
        openedSources.add(event.source.id);
        mergedSources.add(event.source.id);
        totals.openedPullRequests = openedSources.size;
        totals.mergedPullRequests = mergedSources.size;
      }
      totals.pullRequestPoints += eventPoints(event);
      countOutcome(event, true);
    } else if (event.category === "substantive-review") {
      totals.acceptedReviews += 1;
      countOutcome(event, false);
    }
  }

  recordPullRequestOutcomes(snapshot, inMonth, models, clients, totals, { openedSources, openedWithModel, mergedSources, mergedWithModel, mergedWithSignedRun, closedSources, closedWithModel });

  const modelRows = buildModelRows(models);
  const clientRows = buildClientRows(clients);

  totals.distinctModels = modelRows.length;
  totals.distinctClients = clientRows.length;
  return {
    month: selectedMonth,
    availableMonths,
    minimumSample: minOutcomeSample,
    totals,
    models: modelRows,
    clients: clientRows,
    eligibleModels: modelRows.filter((row) => row.meetsMinimumSample),
    eligibleClients: clientRows.filter((row) => row.meetsMinimumSample),
  };
}

/** @throws {never} */
export function summarizeMonthlyOutcomeRates(snapshot: ModelOutcomeSnapshot): ReadonlyArray<MonthlyOutcomeRates> {
  return availableMonthsOf(snapshot).map((month) => {
    const summary = summarizeModelOutcomes(snapshot, { month });
    return {
      month,
      models: summary.eligibleModels.map((row) => ({
        name: row.key,
        opened: row.openedPullRequests,
        merged: row.mergedPullRequests,
        closed: row.closedPullRequests,
        decided: row.decidedPullRequests,
        mergeRate: row.mergeRate,
      })),
      clients: summary.eligibleClients.map((row) => ({
        name: row.client,
        opened: row.openedPullRequests,
        merged: row.mergedPullRequests,
        closed: row.closedPullRequests,
        decided: row.decidedPullRequests,
        mergeRate: row.mergeRate,
      })),
      openedPullRequests: summary.totals.openedPullRequests,
      mergedPullRequests: summary.totals.mergedPullRequests,
      closedPullRequests: summary.totals.closedPullRequests,
    };
  });
}
