// spec/frontend/fundPool.md, "Story: Fund a pool one step at a time"; spec/frontend/fundPool.md, "Funding aims at this month only while it can still count, and otherwise at the next one"; spec/frontend/fundPool.md, "Saving the amount changes the reward alone"; spec/frontend/fundPool.md, "The amount to deposit covers what the vault must hold for the month to count"; spec/frontend/fundPool.md, "A deadline is midnight UTC on the 1st, told in the viewer's own time"
import { fromAmount, toAmount } from "@repo/settlement/kernels/amounts";
import { isPeriod, type Period, periodContaining, periodStartSeconds, shiftPeriod } from "@repo/settlement/kernels/calendar";
import { countedCap, countsOnHolding, type FundFacts, mayStopHere, needsLock, nextStep, targetPeriodOf, targetsNow } from "../../../../gen/frontend__fundPool.ts";
import { heldMonthStartsAtHours } from "../../../../gen/frontend__projections.ts";
import type { Chain } from "@repo/settlement/kernels/networks";
import { MAINNETS } from "../../../kernels/assetText.ts";
import { networkPays } from "../../../kernels/payingNetworks.ts";
import type { FundingVault, PoolFunding } from "../../../kernels/poolFunding.ts";
import { deploymentsOf, type FundingProject, monthlyCapAt } from "../vault/project.schema.ts";

const periodAt = (nowMs: number) => periodContaining(Math.floor(nowMs / 1000));

const hourMs = 3_600_000;
const startDay = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", timeZone: "UTC" }).format(heldMonthStartsAtHours * hourMs);

/** @throws {never} */
function hourAt(nowMs: number): number {
  return Math.floor(nowMs / hourMs);
}

/** @throws {never} */
function sumOpen(read: FundingVault | undefined, period: Period): bigint {
  return (read?.pledges ?? []).reduce((total, pledge) => (pledge.open && pledge.period === period ? total + pledge.amount : total), 0n);
}

/** @throws {never} */
export function countsFromText(facts: FundFacts, nowMs: number): string | undefined {
  return facts.onHolding && hourAt(nowMs) < heldMonthStartsAtHours ? startDay : undefined;
}

const monthsShown = [0, 1, 2, 3];

const payingVaults = (project: FundingProject) => deploymentsOf(project).filter((deployment) => networkPays(deployment.network));

/** @throws {never} */
export function guidable(project: FundingProject): boolean {
  return payingVaults(project).length <= 1;
}

/** @throws {RangeError} */
export function targetPeriod(facts: FundFacts, nowMs: number): Period {
  const target = targetPeriodOf(facts, periodAt(nowMs));
  if (!isPeriod(target)) throw new RangeError(`${target} is not a calendar month`);
  return target;
}

/** @throws {RangeError} */
export function fundFacts({ project, network, row, funding, walletConfirmed, nowMs }: {
  readonly project: FundingProject;
  readonly network: Chain | undefined;
  readonly row: FundingVault | undefined;
  readonly funding: PoolFunding;
  readonly walletConfirmed: boolean;
  readonly nowMs: number;
}): FundFacts | undefined {
  const exists = payingVaults(project).length > 0;
  const read = exists ? row : undefined;
  const free = read?.freeBalance ?? undefined;
  if (exists && (funding.facts.read !== "PoolCurrent" || free === undefined)) return undefined;
  const paid = exists || network === undefined || networkPays(MAINNETS[network]);
  const current = periodAt(nowMs);
  const openLocked = read?.openPledgedGross ?? undefined;
  const onHolding = countsOnHolding(hourAt(nowMs), current, !exists || openLocked !== undefined);
  const lastMonth = onHolding ? fromAmount(funding.facts.earlierAmount) : fromAmount(funding.facts.priorAmount);
  const lastMonthLocked = sumOpen(read, shiftPeriod(current, -1));
  return {
    display: funding.display,
    months: monthsShown.map((ahead) => {
      const period = shiftPeriod(current, ahead);
      return { cap: countedCap(toAmount(monthlyCapAt(project, period)), paid), locked: toAmount(read?.pledges?.find((pledge) => pledge.period === period)?.amount ?? 0n) };
    }),
    priorOwed: toAmount(funding.facts.priorPending && lastMonth > lastMonthLocked ? lastMonth - lastMonthLocked : 0n),
    walletConfirmed,
    vault: {
      exists,
      locks: openLocked !== undefined,
      startedEarlier: (read?.monthStarts ?? []).some((start) => start.period < current),
      startRead: (read?.monthStarts ?? []).some((start) => start.period === current),
      free: toAmount(free ?? 0n),
      openLocked: toAmount(openLocked ?? 0n),
    },
    onHolding,
  };
}

const monthName = new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "UTC" });

/** @throws {never} */
function targetMonth(target: Period): string {
  return monthName.format(new Date(periodStartSeconds(target) * 1000));
}

/** @throws {RangeError} */
function startText(target: Period, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", hour: "numeric", minute: "2-digit", timeZone }).formatToParts(new Date(periodStartSeconds(target) * 1000));
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((candidate) => candidate.type === type)?.value ?? "";
  return `${part("month")} ${part("day")}, ${part("hour")}:${part("minute")} ${part("dayPeriod")}`;
}

/** @throws {RangeError} */
export function deadlineText(facts: FundFacts, nowMs: number, timeZone: string, locks = needsLock(facts)): string {
  const { exists } = facts.vault;
  const target = targetPeriod(facts, nowMs);
  const month = targetMonth(target);
  if (targetsNow(facts)) {
    if (!exists) return `${month} can still count.`;
    const from = countsFromText(facts, nowMs);
    if (from !== undefined) return `${month} counts from ${from} once the full amount is in.`;
    return locks ? `Lock ${month} for it to count.` : `${month} counts as soon as the full amount is in.`;
  }
  const by = startText(target, timeZone);
  if (facts.onHolding && !locks) return `Deposit by ${by} for ${month} to count from its first day.`;
  return locks ? `Deposit by ${by}, then come back at that time to lock ${month}.` : `Deposit by ${by} for ${month} to count.`;
}

/** @throws {RangeError} */
export function sponsorDeadlineText(facts: FundFacts, nowMs: number, timeZone: string): string {
  return targetsNow(facts) && needsLock(facts) ? `${targetMonth(targetPeriod(facts, nowMs))} can still count.` : deadlineText(facts, nowMs, timeZone, false);
}

/** @throws {RangeError} */
export function stopHereText(facts: FundFacts, nowMs: number, timeZone: string): string | undefined {
  return mayStopHere(facts) && !targetsNow(facts) ? `You can stop here and come back before ${startText(targetPeriod(facts, nowMs), timeZone)}.` : undefined;
}

/** @throws {RangeError} */
export function lockOpensText(facts: FundFacts, nowMs: number, timeZone: string): string | undefined {
  if (targetsNow(facts) || nextStep(facts) !== "StepLock") return undefined;
  const target = targetPeriod(facts, nowMs);
  return `The money is in. Come back on ${startText(target, timeZone)} to lock ${targetMonth(target)}.`;
}
