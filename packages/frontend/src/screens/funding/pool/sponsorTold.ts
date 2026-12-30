// spec/frontend/fundPool.md, "A sponsor's link carries a number of months, and the page works the amount out"; spec/frontend/fundPool.md, "A deadline is midnight UTC on the 1st, told in the viewer's own time"; spec/frontend/fundPool.md, "A month is called ready when nothing is missing, and funded only when pool funding says so"; spec/frontend/presentation.md, "Project tokens have one dollar prefix while native and approved stablecoin tickers have none"
import { formatBaseUnits, fromAmount } from "@repo/settlement/kernels/amounts";
import { type Period, periodContaining, shiftPeriod } from "@repo/settlement/kernels/calendar";
import { asksBesides, awaitsLock, type FundFacts, keepsLastMonth, keepsThisMonth, missing, monthCovered, monthShort, saysFunded, showsDeadline, sponsorAsk, type SponsorAsk, targetCap } from "../../../../gen/frontend__fundPool.ts";
import { assetSymbol, CHAIN_NAMES } from "../../../kernels/assetText.ts";
import type { RewardAsset } from "../../../kernels/rewardSummary.ts";
import { sponsorDeadlineText, targetPeriod } from "./facts.ts";
import type { LinkMonths } from "./sponsorLink.ts";
import { monthText } from "./steps.ts";

export interface SponsorTold {
  readonly ask: SponsorAsk;
  readonly months: string;
  readonly month: string;
  readonly amount: string;
  readonly monthly: string;
  readonly covered: string | undefined;
  readonly besides: string | undefined;
  readonly deadline: string | undefined;
  readonly funded: string | undefined;
  readonly awaitsLock: boolean;
}

export interface SponsorInput {
  readonly facts: FundFacts;
  readonly asset: RewardAsset | undefined;
  readonly nowMs: number;
  readonly timeZone: string;
  readonly linked: LinkMonths;
}

/** @throws {never} */
function namesText(periods: ReadonlyArray<Period>): string {
  const names = periods.map(monthText);
  const [first, last] = [periods[0], periods.at(-1)];
  if (first === undefined || last === undefined) return "";
  if (periods.length === 1) return monthText(first);
  if (shiftPeriod(first, periods.length - 1) === last) return `${monthText(first)} to ${monthText(last)}`;
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/** @throws {RangeError} */
function besidesText(facts: FundFacts, linked: LinkMonths, nowMs: number, amount: (value: bigint) => string): string | undefined {
  const extra = fromAmount(asksBesides(facts, linked));
  const running = periodContaining(Math.floor(nowMs / 1000));
  const kept = [...(keepsThisMonth(facts) ? [monthText(running)] : []), ...(keepsLastMonth(facts) ? [`${monthText(shiftPeriod(running, -1))}'s unpaid amount`] : [])];
  return extra === 0n || kept.length === 0 ? undefined : `${amount(extra)} of it keeps ${kept.join(" and ")} covered.`;
}

/** @throws {RangeError} */
export function sponsorTold({ facts, asset, nowMs, timeZone, linked }: SponsorInput): SponsorTold {
  const ask = sponsorAsk(facts, linked);
  const amount = (value: bigint) => (asset === undefined ? "" : `${formatBaseUnits({ value, decimals: asset.decimals })} ${assetSymbol(asset) ?? asset.symbol}`);
  const target = targetPeriod(facts, nowMs);
  const offsets = [0, 1, 2];
  const named = (kept: typeof monthShort) => offsets.filter((offset) => kept(facts, linked, offset)).map((offset) => shiftPeriod(target, offset));
  const held = named(monthCovered);
  const months = namesText(named(monthShort));
  const areCovered = `${namesText(held)} ${held.length === 1 ? "is" : "are"} covered.`;
  return {
    ask,
    months,
    month: monthText(target),
    amount: `${amount(fromAmount(missing(facts, linked)))} for ${months}`,
    monthly: `${amount(fromAmount(targetCap(facts)))} a month${asset === undefined ? "" : ` on ${CHAIN_NAMES[asset.network]}`}`,
    covered: ask === "SponsorCovered" ? `${areCovered} You can still add to the pool.` : ask === "SponsorPays" && held.length > 0 ? `${areCovered} This money is for ${months}.` : undefined,
    besides: ask === "SponsorPays" ? besidesText(facts, linked, nowMs, amount) : undefined,
    deadline: showsDeadline(facts, linked) ? sponsorDeadlineText(facts, nowMs, timeZone) : undefined,
    funded: saysFunded(facts) ? `${monthText(periodContaining(Math.floor(nowMs / 1000)))} is funded.` : undefined,
    awaitsLock: awaitsLock(facts, linked),
  };
}
