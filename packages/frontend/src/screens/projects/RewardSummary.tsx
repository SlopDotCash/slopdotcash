// spec/frontend/projections.md, "A pool says what it pays in and nothing about its value"; spec/frontend/projections.md, "A month that is not Funded says it is unfunded, and an owner's own text adds no amount"; spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"; spec/frontend/projections.md, "A monthly pool shows its amount only while its vaults fund the month, and a listing whose funding read failed says so"; spec/frontend/views.md, "A published maintainer share shows this month's share, and next month's while a change waits"; spec/frontend/views.md, "A project card shows one reward variant per registry policy, and a paid bounty-only program replaces ordinary work on cards"; spec/frontend/presentation.md, "Project tokens have one dollar prefix while native and approved stablecoin tickers have none"
import { ExternalLink, Status } from "@repo/ui";
import { formatPeriod } from "@repo/settlement/kernels/calendar";
import type { ReactNode } from "react";
import { fundingNotice, shareLineShown } from "../../../gen/frontend__projections.ts";
import type { PoolFunding } from "../../kernels/poolFunding.ts";
import { projectRewardSummaries, type RewardSummary as Summary } from "../../kernels/rewardSummary.ts";
import { bountyFundingLabel, compactPrizeLabel, paidIn } from "../home/listing.ts";
import type { ShownProject } from "./project.schema.ts";
import { formatMonth, shownPool } from "./summary.ts";

export type RewardSummaryProps = {
  project: ShownProject;
  funding: PoolFunding;
  shareNotice: string | null;
};

const linkClass = "text-primary underline underline-offset-4 hover:decoration-2";

const lineClass = "text-gold";

/** @throws {RangeError} */
function lineOf(summary: Summary, project: ShownProject): ReactNode {
  switch (summary.kind) {
    case "monthly-pool":
      return (
        <>
          {summary.amount}
          {summary.token ? (
            <>
              {" "}
              <ExternalLink href={summary.token.url} className={linkClass}>
                {summary.token.symbol}
              </ExternalLink>
            </>
          ) : null}
          {" /mo"}
        </>
      );
    case "security-bounty": {
      const per = summary.eligibility === "critical-loss-of-funds" ? "/ critical finding" : "/ finding";
      const status = summary.status === "open" ? "" : ` · bounty ${summary.status}`;
      const funding = project.securityBounty ? ` · ${bountyFundingLabel(project.securityBounty)}` : "";
      return `${summary.amount} ${per}${status}${funding}`;
    }
    case "external-prize":
      return summary.amount ? `${compactPrizeLabel(summary.amount)} external prize` : "External prize";
    case "points-only":
      return null;
    default: {
      const _exhaustive: never = summary;
      return _exhaustive;
    }
  }
}

export function RewardSummary({ project, funding, shareNotice }: RewardSummaryProps) {
  const shown = shownPool(project, funding);
  const notice = fundingNotice(funding.facts, project.securityBounty?.rewardMode === "bounty-only");
  const pays = paidIn({ funding: funding.facts, rewardAsset: project.rewardAsset });
  return (
    <div className="flex flex-col gap-1">
      {notice ? (
        <p className="font-medium text-warn">
          <Status presentation={{ tone: "Caution", icon: "Alert", label: notice }} />
        </p>
      ) : null}
      {funding.display === "PoolWithdrawn" ? (
        <p className="font-medium text-warn">{`Funds were withdrawn from the vault during ${formatMonth(formatPeriod(funding.period))}; it no longer covers this month's amount.`}</p>
      ) : null}
      {projectRewardSummaries(shown).filter((summary) => summary.kind !== "points-only").map((summary) => (
        <p key={summary.kind} className={lineClass}>
          {lineOf(summary, shown)}
        </p>
      ))}
      {pays === undefined ? null : <p className={lineClass}>{pays}</p>}
      {shareNotice && shareLineShown(funding.facts) ? <p className={lineClass}>{shareNotice}</p> : null}
    </div>
  );
}
