// spec/frontend/fundPool.md, "Funding aims at this month only while it can still count, and otherwise at the next one"; spec/frontend/fundPool.md, "The amount to deposit covers what the vault must hold for the month to count"; spec/frontend/fundPool.md, "A deadline is midnight UTC on the 1st, told in the viewer's own time"
import { toAmount } from "@repo/settlement/kernels/amounts";
import { isPeriod, type Period, periodContaining, periodStartSeconds, shiftPeriod } from "@repo/settlement/kernels/calendar";
import { type FundFacts, nextStep, targetPeriodOf, targetsNow } from "../../../../gen/frontend__fundPool.ts";
import type { PoolDisplay } from "../../../../gen/frontend__projections.ts";
import type { FundingVault } from "../../../kernels/poolFunding.ts";
import { deploymentsOf, type FundingProject, monthlyCapAt } from "../vault/project.schema.ts";

const periodAt = (nowMs: number) => periodContaining(Math.floor(nowMs / 1000));

const lockedIn = (row: FundingVault | undefined, period: Period) => toAmount(row?.pledges?.find((pledge) => pledge.period === period)?.amount ?? 0n);

/** @throws {RangeError} */
export function targetPeriod(facts: FundFacts, nowMs: number): Period {
  const target = targetPeriodOf(facts, periodAt(nowMs));
  if (!isPeriod(target)) throw new RangeError(`${target} is not a calendar month`);
  return target;
}

/** @throws {RangeError} */
export function fundFacts({ project, row, display, walletConfirmed, nowMs }: {
  readonly project: FundingProject;
  readonly row: FundingVault | undefined;
  readonly display: PoolDisplay;
  readonly walletConfirmed: boolean;
  readonly nowMs: number;
}): FundFacts {
  const current = periodAt(nowMs);
  const lockedNow = lockedIn(row, current);
  const openLocked = row?.openPledgedGross ?? undefined;
  const facts: FundFacts = {
    display,
    capNow: toAmount(monthlyCapAt(project, current)),
    capNext: toAmount(monthlyCapAt(project, shiftPeriod(current, 1))),
    walletConfirmed,
    vault: {
      exists: row !== undefined || deploymentsOf(project).length > 0,
      locks: openLocked !== undefined,
      startedEarlier: (row?.monthStarts ?? []).some((start) => start.period < current),
      free: toAmount(row?.freeBalance ?? 0n),
      openLocked: toAmount(openLocked ?? 0n),
      lockedNow,
      lockedTarget: lockedNow,
    },
  };
  return { ...facts, vault: { ...facts.vault, lockedTarget: lockedIn(row, targetPeriod(facts, nowMs)) } };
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
export function deadlineText(facts: FundFacts, nowMs: number, timeZone: string): string {
  const { locks } = facts.vault;
  if (targetsNow(facts)) return locks ? "Lock this month for it to count." : "Funds count as soon as they arrive.";
  const target = targetPeriod(facts, nowMs);
  const by = startText(target, timeZone);
  return locks ? `Deposit and lock by ${by} for ${targetMonth(target)} to count from its first day.` : `Deposit by ${by} for ${targetMonth(target)} to count.`;
}

/** @throws {RangeError} */
export function lockOpensText(facts: FundFacts, nowMs: number, timeZone: string): string | undefined {
  if (targetsNow(facts) || nextStep(facts) !== "StepLock") return undefined;
  const target = targetPeriod(facts, nowMs);
  return `The money is in. Come back on ${startText(target, timeZone)} to lock ${targetMonth(target)}.`;
}
