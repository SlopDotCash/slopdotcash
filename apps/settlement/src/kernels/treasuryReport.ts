// spec/settlement/treasuryPools.md, "Every sponsored pool names one match basis: an outside match, the project's consent to task licensing, or a standing share for the treasury"; spec/settlement/treasuryPools.md, "The treasury funds a pool only in a month of its rotation, and stops once two months in a row pass without outside money"; spec/settlement/treasuryPools.md, "One report a month shows every pool, what the treasury paid, what outsiders paid and what was awarded and claimed"; spec/settlement/vaultDeposits.md, "A funders read that names a listed deposit continues the list after it"
import { Schema } from "effect";
import {
  type Award,
  type Deposit,
  type MatchBasis,
  type Registry,
  type Report,
  claimedPercent,
  followOnMinimumMicro,
  followOnMonths,
  monthlyBudgetMicro,
  monthlyReport,
  outsidePerTreasuryDollar,
  programmeBudgetMicro,
  programmeMonths,
  teamBudgetMicro,
} from "../../gen/settlement__treasuryPools.ts";
import { fundersPage } from "../../gen/settlement__vaultDeposits.ts";
import { type Period, formatPeriod, isPeriod, parsePeriod, periodContaining, periodStartSeconds, shiftPeriod } from "./calendar.ts";
import { NETWORKS, isNetworkKey } from "./networks.ts";

export const treasuryRegistryPath = "/treasury-pools.json";
export const poolFundingPath = "/api/v1/pool-funding";
export const cycleIndexPath = "/data/cycles/index.json";
export const treasuryTerms = { monthlyBudgetMicro, programmeMonths, programmeBudgetMicro, teamBudgetMicro, followOnMonths, followOnMinimumMicro, outsidePerTreasuryDollar, claimedPercent } as const;
const maxReportProjects = 500;
const maxDepositPages = 2000;

const projectId = /^[a-z0-9][a-z0-9-]*$/u;
const evmWallet = /^0x[0-9a-fA-F]{40}$/iu;
const solanaWallet = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/u;
const base58Alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const baseUnits = /^(?:0|[1-9][0-9]*)$/u;

const bases = { "outside-match": "OutsideMatch", "task-licensing-consent": "TaskLicensingConsent", "treasury-share": "TreasuryShare" } as const satisfies Record<string, MatchBasis>;

const RegistryFile = Schema.Struct({
  schemaVersion: Schema.Literal("1"),
  firstMonth: Schema.NullOr(Schema.String),
  treasury: Schema.Array(Schema.String),
  teamWallets: Schema.Array(Schema.String),
  pools: Schema.Array(Schema.Struct({
    projectId: Schema.String,
    team: Schema.Boolean,
    basis: Schema.Literals(["outside-match", "task-licensing-consent", "treasury-share"]),
    fromMonth: Schema.String,
    throughMonth: Schema.NullOr(Schema.String),
    insiders: Schema.Array(Schema.String),
  })),
});

const PoolFundingFile = Schema.Struct({
  schema: Schema.Literal("slop-pool-funding-v1"),
  projects: Schema.Array(Schema.Struct({ projectId: Schema.String })),
});

const DepositPage = Schema.Struct({
  projectId: Schema.String,
  deposits: Schema.Array(Schema.Struct({
    id: Schema.String,
    network: Schema.String,
    depositor: Schema.String,
    amountBase: Schema.String,
    assetAddress: Schema.String,
    assetDecimals: Schema.Number,
    depositedAt: Schema.String,
  })),
  total: Schema.Number,
});
type DepositPage = typeof DepositPage.Type;

const CycleIndexFile = Schema.Struct({
  generatedAt: Schema.String,
  cycles: Schema.Array(Schema.Struct({
    projectId: Schema.String,
    cycleId: Schema.String,
    kind: Schema.String,
    approvedAt: Schema.NullOr(Schema.String),
    reward: Schema.Struct({ approvedMinor: Schema.String, paidMinor: Schema.String }),
  })),
});

export interface ProjectDeposits {
  readonly projectId: string;
  readonly pages: ReadonlyArray<unknown>;
}

export interface TreasuryReport extends Omit<Report, "month"> {
  readonly month: string;
  readonly firstMonth: string | null;
  readonly cyclesGeneratedAt: string;
}

/** @throws {RangeError} */
function month(text: string, field: string): Period {
  const found = parsePeriod(text.trim());
  if (found === undefined) throw new RangeError(`${field} must be a month written YYYY-MM`);
  return found;
}

/** @throws {RangeError} */
function micro(text: string, field: string): number {
  const recorded = text.trim();
  const value = baseUnits.test(recorded) ? Number(recorded) : Number.NaN;
  if (!Number.isSafeInteger(value)) throw new RangeError(`${field} must be a whole number of base units below 2^53`);
  return value;
}

/** @throws {never} */
function walletKey(address: string): string {
  const recorded = address.trim();
  return /^0x/iu.test(recorded) ? recorded.toLowerCase() : recorded;
}

/** @throws {never} */
function isValidWallet(raw: string): boolean {
  const address = raw.trim();
  if (evmWallet.test(address)) return true;
  if (!solanaWallet.test(address)) return false;
  let value = 0n;
  for (const character of address) value = value * 58n + BigInt(base58Alphabet.indexOf(character));
  let bytes = 0;
  for (; value > 0n; value >>= 8n) bytes += 1;
  let zeros = 0;
  while (address[zeros] === "1") zeros += 1;
  return zeros + bytes === 32;
}

/** @throws {RangeError} */
function wallets(addresses: ReadonlyArray<string>, field: string): string[] {
  for (const address of addresses) if (!isValidWallet(address)) throw new RangeError(`${field} wallet ${address} is not an EVM or Solana address`);
  return [...new Set(addresses.map(walletKey))];
}

/** @throws {RangeError} */
export function reportMonth(text: string): Period {
  return month(text, "--month");
}

/** @throws {Error} */
const recordedValue = (value: unknown): unknown => (typeof value === "string" ? value.trim() : value);
const recordedList = (value: unknown): unknown => (Array.isArray(value) ? value.map(recordedValue) : value);
const recordedSlug = (value: unknown): unknown => (typeof value === "string" ? value.trim().toLowerCase() : value);

function recordedRegistry(raw: unknown): unknown {
  if (typeof raw !== "object" || raw === null) return raw;
  const file = raw as Record<string, unknown>;
  return {
    ...file,
    schemaVersion: recordedValue(file.schemaVersion),
    firstMonth: recordedValue(file.firstMonth),
    treasury: recordedList(file.treasury),
    teamWallets: recordedList(file.teamWallets),
    pools: Array.isArray(file.pools)
      ? file.pools.map((pool) => {
          if (typeof pool !== "object" || pool === null) return pool;
          const recorded = pool as Record<string, unknown>;
          return {
            ...recorded,
            projectId: recordedSlug(recorded.projectId),
            basis: typeof recorded.basis === "string" ? recorded.basis.trim().toLowerCase().replace(/[ _]/gu, "-") : recorded.basis,
            fromMonth: recordedValue(recorded.fromMonth),
            throughMonth: recordedValue(recorded.throughMonth),
            insiders: recordedList(recorded.insiders),
          };
        })
      : file.pools,
  };
}

function recordedPoolFunding(raw: unknown): unknown {
  if (typeof raw !== "object" || raw === null) return raw;
  const file = raw as Record<string, unknown>;
  return {
    ...file,
    schema: typeof file.schema === "string" ? file.schema.trim().toLowerCase() : file.schema,
    projects: Array.isArray(file.projects)
      ? file.projects.map((project) => {
          if (typeof project !== "object" || project === null) return project;
          const recorded = project as Record<string, unknown>;
          return { ...recorded, projectId: recordedSlug(recorded.projectId) };
        })
      : file.projects,
  };
}

export function parseTreasuryRegistry(raw: unknown): Registry {
  const file = Schema.decodeUnknownSync(RegistryFile)(recordedRegistry(raw));
  const pools = file.pools.map((pool) => {
    if (!projectId.test(pool.projectId)) throw new RangeError(`pool ${pool.projectId} is not a project id`);
    const fromMonth = month(pool.fromMonth, `pool ${pool.projectId} fromMonth`);
    const throughMonth = pool.throughMonth === null ? 0 : month(pool.throughMonth, `pool ${pool.projectId} throughMonth`);
    if (throughMonth !== 0 && throughMonth < fromMonth) throw new RangeError(`pool ${pool.projectId} ends before it starts`);
    return { project: pool.projectId, team: pool.team, basis: bases[pool.basis], fromMonth, throughMonth, insiders: wallets(pool.insiders, `pool ${pool.projectId} insider`) };
  });
  if (new Set(pools.map((pool) => pool.project)).size !== pools.length) throw new RangeError("the registry names a pool twice");
  return {
    firstMonth: file.firstMonth === null ? 0 : month(file.firstMonth, "firstMonth"),
    treasury: wallets(file.treasury, "treasury"),
    teamWallets: wallets(file.teamWallets, "team"),
    pools,
  };
}

/** @throws {Error} */
export function reportProjects(registry: Registry, poolFunding: unknown): readonly string[] {
  const funded = Schema.decodeUnknownSync(PoolFundingFile)(recordedPoolFunding(poolFunding)).projects.map((project) => project.projectId).filter((id) => projectId.test(id));
  const projects = [...new Set([...registry.pools.map((pool) => pool.project), ...funded])].sort();
  if (projects.length > maxReportProjects) throw new RangeError(`more than ${maxReportProjects} projects to read`);
  return projects;
}

/** @throws {never} */
function depositsPath(project: string, before?: string): string {
  return `/api/v1/payments/projects/${encodeURIComponent(project)}/deposits${before === undefined ? "" : `?before=${encodeURIComponent(before)}`}`;
}

/** @throws {never} */
function coveredFrom(registry: Registry, reported: Period): number {
  const start = isPeriod(registry.firstMonth) && registry.firstMonth < reported ? registry.firstMonth : reported;
  return periodStartSeconds(shiftPeriod(start, -(followOnMonths + 1)));
}

/** @throws {RangeError} */
function depositTime(project: string, depositedAt: string): number {
  const millis = Date.parse(depositedAt);
  const time = Math.floor(millis / 1000);
  if (!Number.isSafeInteger(time) || new Date(millis).toISOString() !== depositedAt) throw new RangeError(`a deposit of ${project} has no valid time`);
  return time;
}

/** @throws {Error} */
function depositPage(project: string, raw: unknown): DepositPage {
  const page = Schema.decodeUnknownSync(DepositPage)(raw);
  if (page.projectId !== project) throw new RangeError(`the deposits of ${project} came back as ${page.projectId}`);
  if (!Number.isSafeInteger(page.total) || page.total < page.deposits.length || page.deposits.length > fundersPage) throw new RangeError(`the deposits of ${project} came back with a page or count the funders read never answers`);
  return page;
}

/** @throws {Error} */
function nextBefore(project: string, page: DepositPage, from: number): string | undefined {
  const oldest = page.deposits.at(-1);
  return oldest === undefined || page.deposits.length < fundersPage || depositTime(project, oldest.depositedAt) < from ? undefined : oldest.id;
}

/** @throws {Error} */
export async function walkDeposits(input: { readonly registry: Registry; readonly month: Period; readonly projectId: string; readonly read: (path: string) => Promise<unknown> }): Promise<ProjectDeposits> {
  const from = coveredFrom(input.registry, input.month);
  const seen = new Set<string>();
  const pages: unknown[] = [];
  let before: string | undefined;
  do {
    if (pages.length === maxDepositPages) throw new RangeError(`the deposits of ${input.projectId} run past ${String(maxDepositPages)} pages`);
    const raw = await input.read(depositsPath(input.projectId, before));
    pages.push(raw);
    before = nextBefore(input.projectId, depositPage(input.projectId, raw), from);
    if (before !== undefined && seen.has(before)) throw new RangeError(`the deposits of ${input.projectId} did not move past ${before}`);
    if (before !== undefined) seen.add(before);
  } while (before !== undefined);
  return { projectId: input.projectId, pages };
}

/** @throws {never} */
function pricedMicro(deposit: { readonly network: string; readonly assetAddress: string; readonly assetDecimals: number; readonly amountBase: string }): number | undefined {
  if (!isNetworkKey(deposit.network) || deposit.assetDecimals !== 6) return undefined;
  const asset = walletKey(deposit.assetAddress);
  const reference = NETWORKS[deposit.network].assets.some((known) => known.decimals === 6 && known.address === asset);
  const value = baseUnits.test(deposit.amountBase) ? Number(deposit.amountBase) : Number.NaN;
  return reference && Number.isSafeInteger(value) ? value : undefined;
}

/** @throws {Error} */
export function treasuryReport(input: { readonly registry: Registry; readonly month: Period; readonly deposits: ReadonlyArray<ProjectDeposits>; readonly cycleIndex: unknown }): TreasuryReport {
  const { registry } = input;
  const from = coveredFrom(registry, input.month);
  const deposits: Deposit[] = [];
  for (const read of input.deposits) {
    const pages = read.pages.map((raw) => depositPage(read.projectId, raw));
    const last = pages.at(-1);
    if (last === undefined || nextBefore(read.projectId, last, from) !== undefined) throw new RangeError(`the deposits of ${read.projectId} were cut short`);
    if (pages.some((page) => page.total !== last.total)) throw new RangeError(`the deposits of ${read.projectId} changed while they were being read`);
    const listed = new Map(pages.flatMap((page) => page.deposits).map((deposit) => [deposit.id, deposit]));
    if (last.deposits.length < fundersPage && listed.size !== last.total) throw new RangeError(`the deposits of ${read.projectId} were cut short`);
    for (const deposit of listed.values()) {
      const amount = pricedMicro(deposit);
      deposits.push({ project: read.projectId, month: periodContaining(depositTime(read.projectId, deposit.depositedAt)), depositor: walletKey(deposit.depositor), micro: amount ?? 0, priced: amount !== undefined });
    }
  }
  const index = Schema.decodeUnknownSync(CycleIndexFile)(input.cycleIndex);
  const seenCycles = new Set<string>();
  const awards: Award[] = index.cycles.flatMap((cycle) => {
    const period = parsePeriod(cycle.cycleId);
    const pooled = registry.pools.some((pool) => pool.project === cycle.projectId);
    if (!pooled || cycle.kind !== "monthly-pool" || cycle.approvedAt === null || period === undefined) return [];
    const key = `${cycle.projectId}\0${cycle.cycleId}`;
    if (seenCycles.has(key)) throw new RangeError(`the cycle index names the ${cycle.cycleId} cycle of ${cycle.projectId} twice`);
    seenCycles.add(key);
    return [{ project: cycle.projectId, month: period, awardedMicro: micro(cycle.reward.approvedMinor, `${cycle.projectId} ${cycle.cycleId} approvedMinor`), claimedMicro: micro(cycle.reward.paidMinor, `${cycle.projectId} ${cycle.cycleId} paidMinor`) }];
  });
  return {
    ...monthlyReport(registry, deposits, awards, input.month),
    month: formatPeriod(input.month),
    firstMonth: isPeriod(registry.firstMonth) ? formatPeriod(registry.firstMonth) : null,
    cyclesGeneratedAt: index.generatedAt,
  };
}
