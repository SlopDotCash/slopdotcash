// spec/frontend/fundPool.md, "A sponsor's link carries a number of months, and the page works the amount out"; spec/frontend/fundPool.md, "A deadline is midnight UTC on the 1st, told in the viewer's own time"; spec/frontend/fundPool.md, "A month is called ready when nothing is missing, and funded only when pool funding says so"
import { formatBaseUnits, fromAmount } from "@repo/settlement/kernels/amounts";
import { periodContaining } from "@repo/settlement/kernels/calendar";
import { awaitsLock, type FundFacts, missing, saysFunded, sponsorAsk, type SponsorAsk, targetCap } from "../../../../gen/frontend__fundPool.ts";
import { CHAIN_NAMES } from "../../../kernels/assetText.ts";
import type { RewardAsset } from "../../../kernels/rewardSummary.ts";
import { sponsorDeadlineText, targetPeriod } from "./facts.ts";
import type { LinkMonths } from "./sponsorLink.ts";
import { monthsText, monthText } from "./steps.ts";

export interface SponsorTold {
  readonly ask: SponsorAsk;
  readonly months: string;
  readonly month: string;
  readonly amount: string;
  readonly monthly: string;
  readonly covered: string | undefined;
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

/** @throws {RangeError} */
export function sponsorTold({ facts, asset, nowMs, timeZone, linked }: SponsorInput): SponsorTold {
  const ask = sponsorAsk(facts, linked);
  const amount = (value: bigint) => (asset === undefined ? "" : `${formatBaseUnits({ value, decimals: asset.decimals })} ${asset.symbol}`);
  const months = monthsText(facts, linked, nowMs);
  return {
    ask,
    months,
    month: monthText(targetPeriod(facts, nowMs)),
    amount: `${amount(fromAmount(missing(facts, linked)))} for ${months}`,
    monthly: `${amount(fromAmount(targetCap(facts)))} a month${asset === undefined ? "" : ` on ${CHAIN_NAMES[asset.network]}`}`,
    covered: ask === "SponsorCovered" ? `${months} ${linked === 1 ? "is" : "are"} covered. You can still add to the pool.` : undefined,
    deadline: ask === "SponsorPays" ? sponsorDeadlineText(facts, nowMs, timeZone) : undefined,
    funded: saysFunded(facts) ? `${monthText(periodContaining(Math.floor(nowMs / 1000)))} is funded.` : undefined,
    awaitsLock: awaitsLock(facts, linked),
  };
}
