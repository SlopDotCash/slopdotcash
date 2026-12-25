// spec/points/seasons.md, "A project takes part in seasons only when its saved setting is exactly yes"; spec/points/seasons.md, "A season is a span of whole UTC months with a theme and the projects that opted in"; spec/points/seasons.md, "A project counts in a season month only while its latest revision since the named one opts in"; spec/points/seasons.md, "A member's season Points are the counted accepted-work credit, less the recorded debits, of each counted project and month"; spec/points/seasons.md, "The season table ranks members by Points alone, and equal Points share a rank"; spec/points/seasons.md, "The model and client table counts the season's pull requests of counted projects with the merge-rate rules and credits merged Points to the declared models and clients"; spec/points/seasons.md, "The model and client table says whether the snapshot covers the whole season"; spec/points/seasons.md, "Each project's share is capped in basis points and excess redistributes to uncapped projects by Points"
import { Schema } from "effect";
import { type PullOutcome, decidedPulls, mergeRateBps } from "../../gen/frontend__views.ts";
import {
  type Admission,
  type Bucket,
  type Coverage,
  type ProjectPoints,
  type PullState,
  type SavedSeasons,
  type Season,
  type SeasonPull,
  cappedSeasonShares as specCappedSeasonShares,
  counted,
  defaultSeasonCapBasisPoints,
  listed,
  outcomeCoverage,
  projectCap,
  seasonPoints,
  seasonRank,
  seasonsOptedIn,
  shareTotal,
  toolPoints,
  toolShown,
  toolTally,
  validCapBasisPoints,
  wellFormedSeasons,
} from "../../gen/points__seasons.ts";
import { countedAwards, latestRevisions, reviewIdentityOf } from "./acceptedWork.ts";
import { PointRevision } from "./records/records.schema.ts";

export const seasonsPath = "/seasons.json";
export const revisionsPath = "/api/v1/project-revisions";
export const journalIndexPath = "/data/points.json";
export const leaderboardPath = "/data/leaderboard.json";
export const journalShards = 16;

const seasonId = /^[a-z0-9][a-z0-9-]{0,62}$/u;
const projectId = /^[a-z0-9](?:[a-z0-9-]{0,41}[a-z0-9])?$/u;
const monthPattern = /^([0-9]{4})-(0[1-9]|1[0-2])$/u;
const digest = /^[0-9a-f]{64}$/u;
const acceptedWork: ReadonlySet<string> = new Set(["merged-pull-request", "trace-doubling", "resolved-issue", "material-test-change", "substantive-review", "evaluated-contribution"]);
const mergedWork: ReadonlySet<string> = new Set(["merged-pull-request", "trace-doubling"]);
const penalty = "slopbot-penalty";
const pullStates = { open: "PullOpen", merged: "PullMerged", closed: "PullClosed" } as const satisfies Record<string, PullState>;

const SeasonsFile = Schema.Struct({
  schemaVersion: Schema.Literal("1"),
  seasons: Schema.Array(Schema.Struct({
    id: Schema.String,
    theme: Schema.String,
    fromMonth: Schema.String,
    throughMonth: Schema.String,
    projects: Schema.Array(Schema.Struct({ projectId: Schema.String, revision: Schema.Int })),
  })),
});

const RevisionList = Schema.Struct({
  schemaVersion: Schema.Literal("1"),
  revisions: Schema.Array(Schema.Struct({ projectId: Schema.String, revision: Schema.Int, manifestSha256: Schema.String, createdAt: Schema.String })),
});
export type PublishedRevision = (typeof RevisionList.Type)["revisions"][number];

const Receipt = Schema.Struct({
  schemaVersion: Schema.Literal("1"),
  projectId: Schema.String,
  revision: Schema.Int,
  manifestSha256: Schema.String,
  manifestText: Schema.String,
});

const AdmissionManifest = Schema.Struct({
  slopbot: Schema.optional(Schema.Struct({ seasons: Schema.optional(Schema.Boolean) })),
  repositories: Schema.optional(Schema.Array(Schema.Struct({ id: Schema.String, aliases: Schema.optional(Schema.Array(Schema.String)) }))),
});

export type SeasonAdmission = Admission & {
  readonly repositories: ReadonlyArray<{ readonly id: string; readonly aliases: ReadonlyArray<string> }>;
};

const JournalIndex = Schema.Struct({
  schemaVersion: Schema.Literal("1"),
  ruleVersion: Schema.Literal("slop-points-v1"),
  generatedAt: Schema.String,
  revisionCount: Schema.Int,
  shards: Schema.Array(Schema.Struct({ path: Schema.String, sha256: Schema.String, count: Schema.Int })),
});
export type JournalIndex = typeof JournalIndex.Type;

const Shard = Schema.Array(Schema.Struct({ sequence: Schema.Int, revision: PointRevision }));

const Leaderboard = Schema.Struct({
  generatedAt: Schema.String,
  window: Schema.Struct({ from: Schema.String, to: Schema.String }),
  repositories: Schema.Array(Schema.Struct({ id: Schema.String, projectId: Schema.String })),
  pullRequestOutcomes: Schema.optional(Schema.Array(Schema.Struct({
    id: Schema.String,
    repository: Schema.String,
    state: Schema.Literals(["open", "merged", "closed"]),
    openedAt: Schema.String,
    outcomeAt: Schema.NullOr(Schema.String),
    models: Schema.Array(Schema.String),
    clients: Schema.Array(Schema.String),
  }))),
});

export interface ToolKeys {
  readonly model: (identifier: string) => string | null;
  readonly client: (value: string) => string | null;
}

export interface SeasonOutcomes {
  readonly generatedAt: string;
  readonly from: string;
  readonly to: string;
  readonly pulls: ReadonlyArray<{ readonly id: string; readonly project: string; readonly month: number; readonly state: PullState; readonly models: ReadonlyArray<string>; readonly clients: ReadonlyArray<string> }> | null;
}

export interface ToolRow {
  readonly rank: number;
  readonly name: string;
  readonly points: number;
  readonly opened: number;
  readonly merged: number;
  readonly closed: number;
  readonly decided: number;
  readonly mergeRateBps: number | null;
}

export interface SeasonTable {
  readonly season: { readonly id: string; readonly theme: string; readonly fromMonth: string; readonly throughMonth: string };
  readonly projects: ReadonlyArray<{ readonly projectId: string; readonly revision: number; readonly countedMonths: ReadonlyArray<string> }>;
  readonly journal: { readonly generatedAt: string; readonly revisionCount: number };
  readonly members: ReadonlyArray<{ readonly rank: number; readonly actor: { readonly id: string; readonly login: string }; readonly points: number }>;
  readonly tools: {
    readonly coverage: Coverage;
    readonly snapshotGeneratedAt: string;
    readonly window: { readonly from: string; readonly to: string };
    readonly models: ReadonlyArray<ToolRow>;
    readonly clients: ReadonlyArray<ToolRow>;
  };
}

/** @throws {RangeError} */
function monthOf(text: string, field: string): number {
  const match = monthPattern.exec(text);
  if (match === null) throw new RangeError(`${field} must be a month written YYYY-MM`);
  return Number(match[1]) * 100 + Number(match[2]);
}

/** @throws {never} */
function monthLabel(month: number): string {
  return `${String(Math.floor(month / 100)).padStart(4, "0")}-${String(month % 100).padStart(2, "0")}`;
}

/** @throws {RangeError} */
function monthOfInstant(iso: string): number {
  const at = new Date(instantMs(iso, `instant ${iso}`));
  return at.getUTCFullYear() * 100 + at.getUTCMonth() + 1;
}

/** @throws {never} */
function monthStartMs(month: number): number {
  return Date.UTC(Math.floor(month / 100), (month % 100) - 1, 1);
}

/** @throws {never} */
function monthEndMs(month: number): number {
  return Date.UTC(Math.floor(month / 100), month % 100, 1);
}

/** @throws {never} */
function seasonMonths(season: Season): ReadonlyArray<number> {
  const months: number[] = [];
  for (let month = season.fromMonth; month <= season.throughMonth; month = month % 100 === 12 ? month + 89 : month + 1) months.push(month);
  return months;
}

const instantPattern = /^(\d{4})-(\d{2})-(\d{2})(?:[Tt](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?([Zz]|[+-]\d{2}:?\d{2}))?$/u;

/** @throws {RangeError} */
function instantMs(iso: string, field: string): number {
  const match = instantPattern.exec(iso);
  const ms = Date.parse(iso);
  if (match === null || !Number.isFinite(ms)) throw new RangeError(`${field} is not an instant`);
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1] ?? 0;
  const hour = match[4] === undefined ? 0 : Number(match[4]);
  const minute = match[5] === undefined ? 0 : Number(match[5]);
  const second = match[6] === undefined ? 0 : Number(match[6]);
  const offset = match[7] === undefined || match[7] === "Z" || match[7] === "z" ? undefined : match[7].replace(":", "");
  const offsetHour = offset === undefined ? 0 : Number(offset.slice(1, 3));
  const offsetMinute = offset === undefined ? 0 : Number(offset.slice(3, 5));
  const real = day >= 1 && day <= daysInMonth
    && minute <= 59 && second <= 59
    && (hour <= 23 || (hour === 24 && minute === 0 && second === 0))
    && offsetHour <= 14 && offsetMinute <= 59 && (offsetHour < 14 || offsetMinute === 0);
  if (!real) throw new RangeError(`${field} is not an instant`);
  return ms;
}

/** @throws {never} */
async function sha256Hex(text: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** @throws {Error} */
export function parseSeasons(raw: unknown): ReadonlyArray<Season> {
  const seasons = Schema.decodeUnknownSync(SeasonsFile)(raw).seasons.map((entry): Season => {
    if (!seasonId.test(entry.id)) throw new RangeError(`season ${entry.id} is not a season id`);
    for (const project of entry.projects) if (!projectId.test(project.projectId)) throw new RangeError(`season ${entry.id} names ${project.projectId}, which is not a project id`);
    return {
      id: entry.id,
      theme: entry.theme.trim(),
      fromMonth: monthOf(entry.fromMonth, `season ${entry.id} fromMonth`),
      throughMonth: monthOf(entry.throughMonth, `season ${entry.id} throughMonth`),
      projects: entry.projects.map((project) => ({ project: project.projectId, revision: project.revision })),
    };
  });
  if (!wellFormedSeasons(seasons)) throw new RangeError("the seasons file needs unique season ids, a theme, a first month no later than the last and each project once with a revision of 1 or more");
  return seasons;
}

/** @throws {RangeError} */
export function seasonNamed(seasons: ReadonlyArray<Season>, id: string): Season {
  const found = seasons.find((season) => season.id === id);
  if (found === undefined) throw new RangeError(`season ${id} is not in the seasons file`);
  return found;
}

/** @throws {Error} */
export function revisionsToRead(season: Season, raw: unknown): ReadonlyArray<PublishedRevision> {
  const published = Schema.decodeUnknownSync(RevisionList)(raw).revisions;
  const seasonEnd = monthEndMs(season.throughMonth);
  return season.projects.flatMap((entry) => {
    if (!published.some((row) => row.projectId === entry.project && row.revision === entry.revision)) throw new RangeError(`${entry.project} has no published revision ${String(entry.revision)}`);
    return published.filter((row) => row.projectId === entry.project && row.revision >= entry.revision && instantMs(row.createdAt, `${row.projectId} revision ${String(row.revision)} createdAt`) < seasonEnd);
  });
}

/** @throws {never} */
export function revisionReceiptPath(row: PublishedRevision): string {
  return `${revisionsPath}/${encodeURIComponent(row.projectId)}/${String(row.revision)}`;
}

/** @throws {Error} */
export async function admissionOf(row: PublishedRevision, raw: unknown): Promise<SeasonAdmission> {
  const receipt = Schema.decodeUnknownSync(Receipt)(raw);
  const label = `${row.projectId} revision ${String(row.revision)}`;
  if (receipt.projectId !== row.projectId || receipt.revision !== row.revision) throw new RangeError(`the receipt for ${label} names ${receipt.projectId} revision ${String(receipt.revision)}`);
  if (!digest.test(receipt.manifestSha256) || receipt.manifestSha256 !== row.manifestSha256 || (await sha256Hex(receipt.manifestText)) !== receipt.manifestSha256) throw new RangeError(`the receipt for ${label} does not match its digest`);
  const manifest = Schema.decodeUnknownSync(AdmissionManifest)(JSON.parse(receipt.manifestText) as unknown);
  const saved = manifest.slopbot?.seasons;
  const setting: SavedSeasons = saved === undefined ? "SeasonsAbsent" : saved ? "SeasonsYes" : "SeasonsNo";
  return {
    project: row.projectId,
    revision: row.revision,
    recordedMonth: monthOfInstant(row.createdAt),
    optedIn: seasonsOptedIn(setting),
    repositories: (manifest.repositories ?? []).map((repository) => ({ id: repository.id, aliases: repository.aliases ?? [] })),
  };
}

/** @throws {Error} */
export function journalIndex(raw: unknown): JournalIndex {
  const index = Schema.decodeUnknownSync(JournalIndex)(raw);
  const expected = Array.from({ length: journalShards }, (_, position) => `/data/points/${position.toString(16)}.json`);
  if (index.shards.map((shard) => shard.path).join() !== expected.join()) throw new RangeError(`the journal index must name its ${String(journalShards)} shards in order`);
  if (index.shards.reduce((total, shard) => total + shard.count, 0) !== index.revisionCount) throw new RangeError("the journal index counts do not add up to its revision count");
  return index;
}

/** @throws {Error} */
export async function journalRevisions(index: JournalIndex, shardTexts: ReadonlyArray<string>): Promise<ReadonlyArray<PointRevision>> {
  const rows: { readonly sequence: number; readonly revision: PointRevision }[] = [];
  for (const [position, shard] of index.shards.entries()) {
    const text = shardTexts[position] ?? "";
    if ((await sha256Hex(text)) !== shard.sha256) throw new RangeError(`${shard.path} does not match the digest the index names`);
    const decoded = Schema.decodeUnknownSync(Shard)(JSON.parse(text) as unknown);
    if (decoded.length !== shard.count) throw new RangeError(`${shard.path} holds ${String(decoded.length)} revisions, not ${String(shard.count)}`);
    rows.push(...decoded);
  }
  rows.sort((left, right) => left.sequence - right.sequence);
  rows.forEach((row, position) => {
    if (row.sequence !== position) throw new RangeError(`the journal sequence breaks at ${String(position)}`);
  });
  return rows.map((row) => row.revision);
}

/** @throws {Error} */
export function seasonOutcomes(raw: unknown, keys: ToolKeys): SeasonOutcomes {
  const snapshot = Schema.decodeUnknownSync(Leaderboard)(raw);
  const projectOf = new Map<string, string>();
  for (const repository of snapshot.repositories) {
    if (projectOf.has(repository.id)) throw new RangeError(`the leaderboard snapshot names repository ${repository.id} twice`);
    projectOf.set(repository.id, repository.projectId);
  }
  const seenPulls = new Set<string>();
  for (const pull of snapshot.pullRequestOutcomes ?? []) {
    if (seenPulls.has(pull.id)) throw new RangeError(`the leaderboard snapshot names pull request ${pull.id} twice`);
    seenPulls.add(pull.id);
  }
  const toolsOf = (values: ReadonlyArray<string>, key: (value: string) => string | null) => [...new Set(values.flatMap((value) => key(value) ?? []))];
  const pulls = snapshot.pullRequestOutcomes?.flatMap((pull) => {
    const project = projectOf.get(pull.repository);
    if (project === undefined) return [];
    return [{ id: pull.id, project, month: monthOfInstant(pull.outcomeAt ?? pull.openedAt), state: pullStates[pull.state], models: toolsOf(pull.models, keys.model), clients: toolsOf(pull.clients, keys.client) }];
  });
  return { generatedAt: snapshot.generatedAt, from: snapshot.window.from, to: snapshot.window.to, pulls: pulls ?? null };
}

/** @throws {RangeError} */
function bucketsOf(counted: ReadonlyArray<PointRevision>, latest: ReadonlyArray<PointRevision>): ReadonlyMap<string, Bucket[]> {
  const buckets = new Map<string, Bucket>();
  const add = (award: PointRevision["award"], credit: number, requested: number) => {
    const month = monthOfInstant(award.occurredAt);
    const key = `${award.actor.id}\0${award.projectId}\0${String(month)}`;
    const bucket = buckets.get(key) ?? { member: award.actor.id, project: award.projectId, month, credit: 0, requested: 0 };
    buckets.set(key, { ...bucket, credit: bucket.credit + credit, requested: bucket.requested + requested });
  };
  for (const { award } of counted) if (acceptedWork.has(award.category)) add(award, award.amount, 0);
  for (const { award } of latest) if (award.category === penalty && award.amount < 0) add(award, 0, -award.amount);
  const byMember = new Map<string, Bucket[]>();
  for (const bucket of buckets.values()) byMember.set(bucket.member, [...(byMember.get(bucket.member) ?? []), bucket]);
  return byMember;
}

/** @throws {never} */
function toolRows(season: Season, admissions: Admission[], pulls: SeasonPull[]): ReadonlyArray<ToolRow> {
  const names = [...new Set(pulls.flatMap((pull) => pull.tools))];
  const shown = names.filter((name) => toolShown(season, admissions, pulls, name)).map((name) => {
    const tally: PullOutcome = toolTally(season, admissions, pulls, name);
    const rate = mergeRateBps(tally);
    return { name, points: toolPoints(season, admissions, pulls, name), opened: tally.opened, merged: tally.merged, closed: tally.closed, decided: decidedPulls(tally), mergeRateBps: rate < 0 ? null : rate };
  });
  const totals = shown.map((row) => row.points);
  return shown
    .map((row) => ({ rank: seasonRank(totals, row.points), ...row }))
    .sort((left, right) => right.points - left.points || right.decided - left.decided || (left.name < right.name ? -1 : left.name > right.name ? 1 : 0));
}

/** @throws {RangeError} */
export function seasonTable(input: { readonly season: Season; readonly admissions: ReadonlyArray<SeasonAdmission>; readonly index: JournalIndex; readonly revisions: ReadonlyArray<PointRevision>; readonly outcomes: SeasonOutcomes }): SeasonTable {
  const { season, index, revisions, outcomes } = input;
  const admissions = [...input.admissions];
  const repositoryIds = new Map<string, string>();
  for (const admission of admissions) {
    for (const repository of admission.repositories) {
      const canonical = repository.id.toLowerCase();
      for (const path of [repository.id, ...repository.aliases]) {
        const key = path.toLowerCase();
        if (!repositoryIds.has(key)) repositoryIds.set(key, canonical);
      }
    }
  }
  const logins = new Map<string, string>();
  for (const revision of revisions) logins.set(revision.award.actor.id, revision.award.actor.login);
  const latest = latestRevisions(revisions);
  const winners = countedAwards(latest, (url) => reviewIdentityOf(url, (ownerRepo) => repositoryIds.get(ownerRepo.toLowerCase())));
  const totals = [...bucketsOf(winners, latest).entries()]
    .map(([member, buckets]) => ({ member, points: seasonPoints(season, admissions, buckets, member) }))
    .filter((entry) => listed(entry.points));
  const points = totals.map((entry) => entry.points);
  const members = totals
    .map((entry) => ({ rank: seasonRank(points, entry.points), actor: { id: entry.member, login: logins.get(entry.member) ?? "" }, points: entry.points }))
    .sort((left, right) => right.points - left.points || (left.actor.id < right.actor.id ? -1 : left.actor.id > right.actor.id ? 1 : 0));
  const pullPoints = new Map<string, number>();
  for (const { award } of winners) if (mergedWork.has(award.category)) pullPoints.set(award.sourceId, (pullPoints.get(award.sourceId) ?? 0) + award.amount);
  const pullsBy = (tools: "models" | "clients"): SeasonPull[] =>
    (outcomes.pulls ?? []).map((pull) => ({ project: pull.project, month: pull.month, tools: [...pull[tools]], state: pull.state, points: pullPoints.get(pull.id) ?? 0 }));
  const coverage = outcomeCoverage(outcomes.pulls !== null, monthStartMs(season.fromMonth), monthEndMs(season.throughMonth), instantMs(outcomes.from, "the snapshot window start"), instantMs(outcomes.to, "the snapshot window end"));
  return {
    season: { id: season.id, theme: season.theme, fromMonth: monthLabel(season.fromMonth), throughMonth: monthLabel(season.throughMonth) },
    projects: season.projects.map((entry) => ({ projectId: entry.project, revision: entry.revision, countedMonths: seasonMonths(season).filter((month) => counted(season, admissions, entry.project, month)).map(monthLabel) })),
    journal: { generatedAt: index.generatedAt, revisionCount: index.revisionCount },
    members,
    tools: {
      coverage,
      snapshotGeneratedAt: outcomes.generatedAt,
      window: { from: outcomes.from, to: outcomes.to },
      models: toolRows(season, admissions, pullsBy("models")),
      clients: toolRows(season, admissions, pullsBy("clients")),
    },
  };
}

export { defaultSeasonCapBasisPoints };

export interface SeasonProjectPoints {
  readonly projectId: string;
  readonly points: number;
}

export interface SeasonProjectShare {
  readonly projectId: string;
  readonly points: number;
  readonly share: number;
  readonly capped: boolean;
}

export interface CappedSeasonAllocation {
  readonly pool: number;
  readonly capBasisPoints: number;
  readonly projectCap: number;
  readonly allocated: number;
  readonly unallocated: number;
  readonly shares: ReadonlyArray<SeasonProjectShare>;
}

/** @throws {RangeError} */
export function cappedSeasonShares(input: {
  readonly pool: number;
  readonly capBasisPoints?: number;
  readonly projects: ReadonlyArray<SeasonProjectPoints>;
}): CappedSeasonAllocation {
  const { pool, projects } = input;
  const capBasisPoints = input.capBasisPoints ?? defaultSeasonCapBasisPoints;
  if (!Number.isSafeInteger(pool) || pool < 0) throw new RangeError("season pool must be a nonnegative safe integer");
  if (!Number.isSafeInteger(capBasisPoints) || !validCapBasisPoints(capBasisPoints)) throw new RangeError("capBasisPoints must be an integer from 1 to 10000");
  const seen = new Set<string>();
  for (const entry of projects) {
    if (!projectId.test(entry.projectId)) throw new RangeError(`season pool names ${entry.projectId}, which is not a project id`);
    if (seen.has(entry.projectId)) throw new RangeError(`season pool names ${entry.projectId} more than once`);
    if (!Number.isSafeInteger(entry.points) || entry.points < 0) throw new RangeError(`season pool points for ${entry.projectId} must be a nonnegative safe integer`);
    seen.add(entry.projectId);
  }
  const orderedIds = [...seen].sort((left, right) => (left < right ? -1 : left > right ? 1 : 0));
  const rankById = new Map(orderedIds.map((id, index) => [id, index + 1]));
  const pointsByRank = new Map<number, SeasonProjectPoints>();
  const ranked: ProjectPoints[] = projects.map((entry) => {
    const rank = rankById.get(entry.projectId) ?? 0;
    pointsByRank.set(rank, entry);
    return { project: rank, points: entry.points };
  });
  const rawShares = specCappedSeasonShares(pool, capBasisPoints, ranked);
  const cap = projectCap(pool, capBasisPoints);
  const allocated = shareTotal(rawShares);
  return {
    pool,
    capBasisPoints,
    projectCap: cap,
    allocated,
    unallocated: pool - allocated,
    shares: rawShares.map((row) => {
      const original = pointsByRank.get(row.project);
      return { projectId: original?.projectId ?? "", points: original?.points ?? 0, share: row.share, capped: row.capped };
    }),
  };
}
