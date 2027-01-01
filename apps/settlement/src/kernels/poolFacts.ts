// spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"; spec/settlement/monthPledges.md, "Pool funding serves a vault's open total, or none without pledge support, with its pledges above zero from the previous UTC month on and every one still open"; spec/settlement/vaultSnapshots.md, "The first finalized read of each UTC month is recorded once per vault and never changes"
import type { Amount } from "../../gen/settlement__money.ts";
import { mainnet, mainnetExecution, reviewedActivation } from "../../gen/settlement__signer.ts";
import { toAmount } from "./amounts.ts";
import { FIRST_PERIOD, type Period, cutoffAt, periodContaining, periodStartSeconds, shiftPeriod } from "./calendar.ts";
import { NETWORKS, isNetworkKey } from "./networks.ts";

export type PoolRead = "PoolLoading" | "PoolCurrent" | "PoolStale" | "PoolFailed";

export interface PoolFacts {
  readonly read: PoolRead;
  readonly monthlyPool: boolean;
  readonly period: number;
  readonly amount: Amount;
  readonly priorAmount: Amount;
  readonly priorPending: boolean;
  readonly freeNow: Amount;
  readonly monthStartRead: boolean;
  readonly freeAtStart: Amount;
  readonly withdrawnSince: boolean;
  readonly pledgeSupport: boolean;
  readonly pledged: Amount;
  readonly hour: number;
  readonly freeAll: Amount;
  readonly earlierAmount: Amount;
  readonly lockedElsewhere: Amount;
  readonly heldSinceStart: Amount;
}

export interface FactsMonthStart {
  readonly period: Period;
  readonly freeBalance: bigint;
  readonly totalGrossWithdrawn: bigint;
  readonly blockTime: number;
}

export interface FactsPledge {
  readonly period: Period;
  readonly amount: bigint;
  readonly open: boolean;
}

export interface FactsVault {
  readonly network: string;
  readonly vault: string;
  readonly freeBalance: bigint | null;
  readonly totalGrossWithdrawn?: bigint;
  readonly monthStarts?: ReadonlyArray<FactsMonthStart>;
  readonly openPledgedGross?: bigint | null;
  readonly pledges?: ReadonlyArray<FactsPledge>;
}

export interface FactsPool {
  readonly monthlyPool: boolean;
  readonly deployments: ReadonlyArray<{ readonly network: string; readonly vault: string }>;
  readonly capFor: (period: Period) => bigint;
}

const firstReadWindowSeconds = 60 * 60;

const canonicalVault = (vault: string) => (/^0x/iu.test(vault) ? vault.toLowerCase() : vault);

const vaultKey = (network: string, vault: string) => `${network}\n${canonicalVault(vault)}`;

const sum = (values: ReadonlyArray<bigint>) => values.reduce((total, value) => total + value, 0n);

const pledgeSupported = (vault: FactsVault) => vault.openPledgedGross !== undefined && vault.openPledgedGross !== null;

/** @throws {never} */
export function networkPays(network: string): boolean {
  if (!isNetworkKey(network)) return false;
  const service = NETWORKS[network].service;
  return !mainnet(service) || mainnetExecution(reviewedActivation, service);
}

/** @throws {RangeError} */
export function poolFacts({ pool, read, vaults, pays, nowSeconds }: {
  pool: FactsPool;
  read: PoolRead;
  vaults: ReadonlyArray<FactsVault>;
  pays: (network: string) => boolean;
  nowSeconds: number;
}): PoolFacts {
  const period = periodContaining(nowSeconds);
  const prior = shiftPeriod(period, -1);
  const recorded = new Set(pool.deployments.filter((deployment) => pays(deployment.network)).map((deployment) => vaultKey(deployment.network, deployment.vault)));
  const seen = new Set<string>();
  const paying = vaults.filter((vault) => {
    const key = vaultKey(vault.network, vault.vault);
    if (!recorded.has(key) || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const pledging = paying.filter(pledgeSupported);
  const counted = paying.filter((vault) => vault.freeBalance !== null && !pledgeSupported(vault));
  const earlier = (vault: FactsVault) => (vault.monthStarts ?? []).some((start) => start.period < period);
  const firstReads = counted.flatMap((vault) => {
    const fresh = !earlier(vault);
    const first = vault.monthStarts?.find((start) => start.period === period && (fresh || start.blockTime - periodStartSeconds(period) < firstReadWindowSeconds));
    if (first === undefined) return [];
    const withdrawn = vault.totalGrossWithdrawn !== undefined && vault.totalGrossWithdrawn > first.totalGrossWithdrawn ? vault.totalGrossWithdrawn - first.totalGrossWithdrawn : 0n;
    const holds = (vault.freeBalance ?? 0n) + withdrawn;
    return [{ first, held: fresh && holds > first.freeBalance ? holds : first.freeBalance, withdrawnNow: vault.totalGrossWithdrawn }];
  });
  const priorOwed = prior >= FIRST_PERIOD && counted.some(earlier);
  const priorPending = nowSeconds < cutoffAt(prior);
  const earlierCap = prior >= FIRST_PERIOD && paying.some(earlier) ? pool.capFor(prior) : 0n;
  const openFor = (chosen: (period: Period) => boolean) =>
    sum(pledging.flatMap((vault) => (vault.pledges ?? []).filter((pledge) => pledge.open && chosen(pledge.period)).map((pledge) => pledge.amount)));
  const openPrior = openFor((pledged) => pledged === prior);
  const countedAsOwed = priorPending ? earlierCap : 0n;
  const held = paying.map((vault) => {
    const free = vault.freeBalance ?? 0n;
    const first = vault.monthStarts?.find((start) => start.period === period);
    if (first === undefined) return free;
    const withdrawn = (vault.totalGrossWithdrawn ?? first.totalGrossWithdrawn) - first.totalGrossWithdrawn;
    const since = withdrawn > 0n ? free + withdrawn : free;
    return since > first.freeBalance ? since : first.freeBalance;
  });
  return {
    read,
    monthlyPool: pool.monthlyPool,
    period,
    amount: toAmount(pool.capFor(period)),
    priorAmount: toAmount(priorOwed ? pool.capFor(prior) : 0n),
    priorPending,
    freeNow: toAmount(sum(counted.map((vault) => vault.freeBalance ?? 0n))),
    monthStartRead: firstReads.length > 0,
    freeAtStart: toAmount(sum(firstReads.map(({ held }) => held))),
    withdrawnSince: firstReads.some(({ first, withdrawnNow }) => withdrawnNow !== undefined && withdrawnNow > first.totalGrossWithdrawn),
    pledgeSupport: pledging.length > 0,
    pledged: toAmount(sum(pledging.flatMap((vault) => (vault.pledges ?? []).filter((pledge) => pledge.period === period).map((pledge) => pledge.amount)))),
    hour: Math.floor(nowSeconds / 3600),
    freeAll: toAmount(sum(paying.map((vault) => vault.freeBalance ?? 0n))),
    earlierAmount: toAmount(earlierCap),
    lockedElsewhere: toAmount(openFor((pledged) => pledged !== period && pledged !== prior) + (openPrior > countedAsOwed ? openPrior - countedAsOwed : 0n)),
    heldSinceStart: toAmount(sum(held)),
  };
}
