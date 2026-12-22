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
  const found = parsePeriod(text);
  if (found === undefined) throw new RangeError(`${field} must be a month written YYYY-MM`);
  return found;
}

/** @throws {RangeError} */
function micro(text: string, field: string): number {
  const value = baseUnits.test(text) ? Number(text) : Number.NaN;
  if (!Number.isSafeInteger(value)) throw new RangeError(`${field} must be a whole number of base units below 2^53`);
  return value;
}

/** @throws {never} */
function walletKey(address: string): string {
  return /^0x/iu.test(address) ? address.toLowerCase() : address;
}

/** @throws {never} */
function isValidWallet(address: string): boolean {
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
export function parseTreasuryRegistry(raw: unknown): Registry {
  const file = Schema.decodeUnknownSync(RegistryFile)(raw);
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
  const funded = Schema.decodeUnknownSync(PoolFundingFile)(poolFunding).projects.map((project) => project.projectId).filter((id) => projectId.test(id));
  const projects = [...new Set([...registry.pools.map((pool) => pool.project), ...funded])].sort();
  if (projects.length > maxReportProjects) throw new RangeError(`more than ${maxReportProjects} projects to read`);
  return projects;
}

/** @throws {never} */
const recordedSlug = (slug: string): string => slug.trim().toLowerCase();
const recordedText = (text: string): string => text.trim();

function depositsPath(project: string, before?: string): string {
  return `/api/v1/payments/projects/${encodeURIComponent(recordedSlug(project))}/deposits${before === undefined ? "" : `?before=${encodeURIComponent(recordedText(before))}`}`;
}

/** @throws {never} */
function coveredFrom(registry: Registry, reported: Period): number {
  const start = isPeriod(registry.firstMonth) && registry.firstMonth < reported ? registry.firstMonth : reported;
  return periodStartSeconds(shiftPeriod(start, -(followOnMonths + 1)));
}

/** @throws {RangeError} */
function depositTime(project: string, rawDepositedAt: string): number {
  const depositedAt = recordedText(rawDepositedAt);
  const millis = Date.parse(depositedAt);
  const time = Math.floor(millis / 1000);
  if (!Number.isSafeInteger(time) || new Date(millis).toISOString() !== depositedAt) throw new RangeError(`a deposit of ${project} has no valid time`);
  return time;
}

/** @throws {Error} */
function recordedDepositPage(raw: unknown): unknown {
  if (typeof raw !== "object" || raw === null) return raw;
  const page = raw as Record<string, unknown>;
  return {
    ...page,
    projectId: typeof page.projectId === "string" ? recordedSlug(page.projectId) : page.projectId,
    deposits: Array.isArray(page.deposits)
      ? page.deposits.map((deposit) => {
          if (typeof deposit !== "object" || deposit === null) return deposit;
          const recorded = deposit as Record<string, unknown>;
          return {
            ...recorded,
            id: typeof recorded.id === "string" ? recordedText(recorded.id) : recorded.id,
            network: typeof recorded.network === "string" ? recordedSlug(recorded.network) : recorded.network,
            depositor: typeof recorded.depositor === "string" ? recordedText(recorded.depositor) : recorded.depositor,
            amountBase: typeof recorded.amountBase === "string" ? recordedText(recorded.amountBase) : recorded.amountBase,
            assetAddress: typeof recorded.assetAddress === "string" ? recordedText(recorded.assetAddress) : recorded.assetAddress,
            depositedAt: typeof recorded.depositedAt === "string" ? recordedText(recorded.depositedAt) : recorded.depositedAt,
          };
        })
      : page.deposits,
  };
}

function depositPage(project: string, raw: unknown): DepositPage {
  const page = Schema.decodeUnknownSync(DepositPage)(recordedDepositPage(raw));
  if (page.projectId !== recordedSlug(project)) throw new RangeError(`the deposits of ${project} came back as ${page.projectId}`);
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
  const projectId = recordedSlug(input.projectId);
  const from = coveredFrom(input.registry, input.month);
  const seen = new Set<string>();
  const pages: unknown[] = [];
  let before: string | undefined;
  do {
    if (pages.length === maxDepositPages) throw new RangeError(`the deposits of ${projectId} run past ${String(maxDepositPages)} pages`);
    const raw = await input.read(depositsPath(projectId, before));
    pages.push(raw);
    before = nextBefore(projectId, depositPage(projectId, raw), from);
    if (before !== undefined && seen.has(before)) throw new RangeError(`the deposits of ${projectId} did not move past ${before}`);
    if (before !== undefined) seen.add(before);
  } while (before !== undefined);
  return { projectId, pages };
}

/** @throws {never} */
function pricedMicro(deposit: { readonly network: string; readonly assetAddress: string; readonly assetDecimals: number; readonly amountBase: string }): number | undefined {
  const network = recordedSlug(deposit.network);
  if (!isNetworkKey(network) || deposit.assetDecimals !== 6) return undefined;
  const asset = walletKey(recordedText(deposit.assetAddress));
  const reference = NETWORKS[network].assets.some((known) => known.decimals === 6 && known.address === asset);
  const amountBase = recordedText(deposit.amountBase);
  const value = baseUnits.test(amountBase) ? Number(amountBase) : Number.NaN;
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
      deposits.push({ project: recordedSlug(read.projectId), month: periodContaining(depositTime(read.projectId, deposit.depositedAt)), depositor: walletKey(recordedText(deposit.depositor)), micro: amount ?? 0, priced: amount !== undefined });
    }
  }
  const rawIndex = Schema.decodeUnknownSync(CycleIndexFile)(input.cycleIndex);
  const index = {
    generatedAt: recordedText(rawIndex.generatedAt),
    cycles: rawIndex.cycles.map((cycle) => ({
      projectId: recordedSlug(cycle.projectId),
      cycleId: recordedText(cycle.cycleId),
      kind: cycle.kind.trim().toLowerCase().replace(/[ _]/gu, "-"),
      approvedAt: cycle.approvedAt === null ? null : recordedText(cycle.approvedAt),
      reward: { approvedMinor: recordedText(cycle.reward.approvedMinor), paidMinor: recordedText(cycle.reward.paidMinor) },
    })),
  };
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
