// spec/settlement/treasuryPools.md, "Every sponsored pool names one match basis: an outside match, the project's consent to task licensing, or a standing share for the treasury"; spec/settlement/treasuryPools.md, "The treasury funds a pool only in a month of its rotation, and stops once two months in a row pass without outside money"; spec/settlement/treasuryPools.md, "One report a month shows every pool, what the treasury paid, what outsiders paid and what was awarded and claimed"
import { Schema } from "effect";
import { type Award, type Deposit, type MatchBasis, type Registry, type Report, followOnMonths, monthlyReport } from "../../gen/settlement__treasuryPools.ts";
import { type Period, formatPeriod, isPeriod, parsePeriod, periodContaining, periodStartSeconds, shiftPeriod } from "./calendar.ts";
import { NETWORKS, isNetworkKey } from "./networks.ts";

export const treasuryRegistryPath = "/treasury-pools.json";
export const poolFundingPath = "/api/v1/pool-funding";
export const cycleIndexPath = "/data/cycles/index.json";
const maxReportProjects = 500;

const projectId = /^[a-z0-9][a-z0-9-]*$/u;
const wallet = /^(?:0x[0-9a-fA-F]{40}|[1-9A-HJ-NP-Za-km-z]{32,44})$/u;
const baseUnits = /^(?:0|[1-9][0-9]*)$/u;

const bases = { "outside-match": "OutsideMatch", "task-licensing-consent": "TaskLicensingConsent", "treasury-share": "TreasuryShare" } as const satisfies Record<string, MatchBasis>;

const RegistryFile = Schema.Struct({
  schemaVersion: Schema.Literal("1"),
  firstMonth: Schema.NullOr(Schema.String),
  treasury: Schema.Array(Schema.String),
  pools: Schema.Array(Schema.Struct({
    projectId: Schema.String,
    team: Schema.Boolean,
    basis: Schema.Literals(["outside-match", "task-licensing-consent", "treasury-share"]),
    fromMonth: Schema.String,
    throughMonth: Schema.NullOr(Schema.String),
  })),
});

const PoolFundingFile = Schema.Struct({
  schema: Schema.Literal("slop-pool-funding-v1"),
  projects: Schema.Array(Schema.Struct({ projectId: Schema.String })),
});

const DepositPage = Schema.Struct({
  projectId: Schema.String,
  deposits: Schema.Array(Schema.Struct({
    network: Schema.String,
    depositor: Schema.String,
    amountBase: Schema.String,
    assetAddress: Schema.String,
    assetDecimals: Schema.Number,
    depositedAt: Schema.String,
  })),
  total: Schema.Number,
});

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

interface ProjectDeposits {
  readonly projectId: string;
  readonly page: unknown;
}

export interface TreasuryReport extends Omit<Report, "month"> {
  readonly month: string;
  readonly firstMonth: string | null;
  readonly unpricedDeposits: number;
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
  return address.startsWith("0x") ? address.toLowerCase() : address;
}

/** @throws {RangeError} */
export function reportMonth(text: string): Period {
  return month(text, "--month");
}

/** @throws {Error} */
export function parseTreasuryRegistry(raw: unknown): Registry {
  const file = Schema.decodeUnknownSync(RegistryFile)(raw);
  for (const address of file.treasury) if (!wallet.test(address)) throw new RangeError(`treasury wallet ${address} is not an EVM or Solana address`);
  const pools = file.pools.map((pool) => {
    if (!projectId.test(pool.projectId)) throw new RangeError(`pool ${pool.projectId} is not a project id`);
    const fromMonth = month(pool.fromMonth, `pool ${pool.projectId} fromMonth`);
    const throughMonth = pool.throughMonth === null ? 0 : month(pool.throughMonth, `pool ${pool.projectId} throughMonth`);
    if (throughMonth !== 0 && throughMonth < fromMonth) throw new RangeError(`pool ${pool.projectId} ends before it starts`);
    return { project: pool.projectId, team: pool.team, basis: bases[pool.basis], fromMonth, throughMonth };
  });
  if (new Set(pools.map((pool) => pool.project)).size !== pools.length) throw new RangeError("the registry names a pool twice");
  return { firstMonth: file.firstMonth === null ? 0 : month(file.firstMonth, "firstMonth"), treasury: [...new Set(file.treasury.map(walletKey))], pools };
}

/** @throws {Error} */
export function reportProjects(registry: Registry, poolFunding: unknown): readonly string[] {
  const funded = Schema.decodeUnknownSync(PoolFundingFile)(poolFunding).projects.map((project) => project.projectId).filter((id) => projectId.test(id));
  const projects = [...new Set([...registry.pools.map((pool) => pool.project), ...funded])].sort();
  if (projects.length > maxReportProjects) throw new RangeError(`more than ${maxReportProjects} projects to read`);
  return projects;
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
  const start = isPeriod(registry.firstMonth) && registry.firstMonth < input.month ? registry.firstMonth : input.month;
  const coveredFrom = periodStartSeconds(shiftPeriod(start, -(followOnMonths + 1)));
  let complete = true;
  let unpricedDeposits = 0;
  const deposits: Deposit[] = [];
  for (const read of input.deposits) {
    const page = Schema.decodeUnknownSync(DepositPage)(read.page);
    if (page.projectId !== read.projectId) throw new RangeError(`the deposits of ${read.projectId} came back as ${page.projectId}`);
    const timed = page.deposits.map((deposit) => ({ deposit, time: Math.floor(Date.parse(deposit.depositedAt) / 1000) }));
    if (timed.some(({ time }) => !Number.isSafeInteger(time))) throw new RangeError(`a deposit of ${read.projectId} has no valid time`);
    if (page.deposits.length < page.total && !timed.some(({ time }) => time < coveredFrom)) complete = false;
    for (const { deposit, time } of timed) {
      const amount = pricedMicro(deposit);
      if (amount === undefined) unpricedDeposits += 1;
      else deposits.push({ project: read.projectId, month: periodContaining(time), depositor: walletKey(deposit.depositor), micro: amount });
    }
  }
  const index = Schema.decodeUnknownSync(CycleIndexFile)(input.cycleIndex);
  const awards: Award[] = index.cycles.flatMap((cycle) => {
    const period = parsePeriod(cycle.cycleId);
    const pooled = registry.pools.some((pool) => pool.project === cycle.projectId);
    if (!pooled || cycle.kind !== "monthly-pool" || cycle.approvedAt === null || period === undefined) return [];
    return [{ project: cycle.projectId, month: period, awardedMicro: micro(cycle.reward.approvedMinor, `${cycle.projectId} ${cycle.cycleId} approvedMinor`), claimedMicro: micro(cycle.reward.paidMinor, `${cycle.projectId} ${cycle.cycleId} paidMinor`) }];
  });
  const report = monthlyReport(registry, deposits, awards, input.month, complete);
  return {
    ...report,
    month: formatPeriod(input.month),
    firstMonth: isPeriod(registry.firstMonth) ? formatPeriod(registry.firstMonth) : null,
    unpricedDeposits,
    cyclesGeneratedAt: index.generatedAt,
  };
}
