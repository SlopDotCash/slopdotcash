// spec/frontend/projections.md, "Award, funding and settlement status are independent facts"; spec/frontend/projections.md, "Monthly and lifetime standings sum the same accepted-work history"; spec/frontend/projections.md, "A month with no archived record ranks everyone but the owner accounts, and says when a share is not listed"; spec/frontend/presentation.md, "Amounts display exactly in their asset's decimals with grouped whole digits and no trailing fraction zeros"
import { Avatar, EmptyState, Status, Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@repo/ui";
import { emptyLeaderboardText, unlistedShareNote } from "../../../gen/frontend__projections.ts";
import { formatRewardMinor } from "../../kernels/assetText.ts";
import { cyclePoolFunding, type FundingVault, type PoolFunding } from "../../kernels/poolFunding.ts";
import { capFor, type ExclusionRelationship, type PoolContributor, type PrizeContributor, type ProjectCycleView } from "../../projections/projectView.ts";
import { isOwnerAccount, publicStandings, reviewerStandings } from "../../projections/standings.ts";
import type { ShownProject } from "../projects/project.schema.ts";
import { formatDate, formatMonth } from "../projects/summary.ts";
import { percentText } from "./labels.ts";

export type CycleAllocationProps = {
  view: ProjectCycleView;
  updatedAt: string;
  project: ShownProject;
  committedMinor?: bigint;
  funding?: PoolFunding;
  vaults?: ReadonlyArray<FundingVault>;
  networkPays?: (network: string) => boolean;
};

const exclusionLabels: Readonly<Record<ExclusionRelationship, string>> = { owner: "owner", "funded-employee": "funded employee", "related-party": "related party" };

export type FundedMeterProps = {
  label?: string;
  fundedMinor: bigint;
  capMinor?: bigint;
  funded: string;
  cap: string;
};

export function FundedMeter({ label, fundedMinor, capMinor, funded, cap }: FundedMeterProps) {
  const share = capMinor !== undefined && capMinor > 0n ? Number(((fundedMinor > capMinor ? capMinor : fundedMinor) * 10_000n) / capMinor) : undefined;
  return (
    <span className="inline-flex items-center gap-2 text-sm">
      {label ? <span>{label}</span> : null}
      {share !== undefined ? (
        <span aria-hidden className="flex h-2 w-24 overflow-hidden rounded-lg bg-secondary">
          {share > 0 ? <span className="bg-primary" style={{ flexGrow: share }} /> : null}
          {share < 10_000 ? <span style={{ flexGrow: 10_000 - share }} /> : null}
        </span>
      ) : null}
      <span className="font-mono tabular-nums">
        {funded} / {cap}
      </span>
    </span>
  );
}

const linkClass = "flex items-center gap-3 text-foreground hover:underline";

/** @throws {never} */
export function weightShare(view: ProjectCycleView, weight: bigint): bigint {
  const total = view.leaders.reduce((sum, leader) => sum + (leader.weight > 0n ? leader.weight : 0n), 0n);
  if (total <= 0n || weight <= 0n) return 0n;
  const share = (weight * 1_000_000n) / total;
  return share > 1_000_000n ? 1_000_000n : share;
}

function RewardValue({ view, leader, project, funded }: { view: ProjectCycleView; leader: PoolContributor | PrizeContributor; project: ShownProject; funded: boolean }) {
  if (leader.payoutExclusion) {
    const why = exclusionLabels[leader.payoutExclusion];
    return (
      <span title={`Excluded from payout: ${why}`}>
        <Status presentation={{ tone: "Neutral", icon: "Ban", label: "Excluded" }} />
        <span className="sr-only"> from payout ({why})</span>
      </span>
    );
  }
  if ("projectedSharePartsPerMillion" in leader) return <>{percentText(leader.projectedSharePartsPerMillion)} share</>;
  if (funded) return <>{formatRewardMinor(leader.simulatedMinor, project.rewardAsset)}</>;
  return <>{percentText(weightShare(view, leader.weight))}</>;
}

export function CycleAllocation({ view, updatedAt, project, committedMinor, funding, vaults, networkPays }: CycleAllocationProps) {
  const reviewers = new Map(reviewerStandings(view.ledger).map((reviewer) => [reviewer.actor.id, reviewer]));
  const everyone: ReadonlyArray<PoolContributor | PrizeContributor> = view.leaders;
  const prizePot = view.kind === "external-prize-share";
  const leaders = [...(prizePot ? everyone : publicStandings(everyone))].sort((left, right) => left.rank - right.rank || left.actor.id.localeCompare(right.actor.id));
  const note = unlistedShareNote(prizePot ? 0 : everyone.filter((leader) => leader.weight > 0n && isOwnerAccount(leader.actor)).length);
  const budget = project.reward.reviewBudget;
  const monthlyPool = view.kind === "monthly-pool" && view.project.reward.kind === "monthly-pool";
  const pool = monthlyPool
    ? cyclePoolFunding({
        cycleId: view.cycle.id,
        fundingState: view.project.reward.fundingState,
        committedMinor,
        funding,
        deployments: project.deployments,
        vaults,
        networkPays,
      })
    : { funded: true, fundedMinor: 0n };
  const capMinor = monthlyPool ? capFor(view.project.reward, view.cycle.id) : 0n;
  return (
    <section aria-labelledby="allocation-heading" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 id="allocation-heading" className="text-xl font-semibold text-foreground">
          {formatMonth(view.cycle.id)}
        </h2>
        <p className="text-sm text-muted-foreground">Updated {formatDate(updatedAt)}</p>
        {budget?.fundingState === "committed" ? (
          <p>
            <FundedMeter label="Reviews" fundedMinor={budget.committedMinor} funded={formatRewardMinor(budget.committedMinor)} cap={budget.monthlyCapDisplay} />
          </p>
        ) : null}
        {monthlyPool ? (
          <p>
            {pool.funded ? (
              <FundedMeter
                fundedMinor={pool.fundedMinor}
                capMinor={capMinor}
                funded={formatRewardMinor(pool.fundedMinor, project.rewardAsset)}
                cap={formatRewardMinor(capMinor, project.rewardAsset)}
              />
            ) : (
              <Status presentation={{ tone: "Neutral", icon: "Dot", label: "Not funded yet" }} />
            )}
          </p>
        ) : null}
      </div>
      {note === "" ? null : <p className="text-sm text-muted-foreground">{note}</p>}
      {leaders.length === 0 ? (
        <EmptyState title={emptyLeaderboardText(everyone.length)} />
      ) : (
        <Table label={`${project.name} leaderboard`}>
          <TableCaption visuallyHidden>{project.name} leaderboard</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead>Rank</TableHead>
              <TableHead>Contributor</TableHead>
              <TableHead>Points</TableHead>
              <TableHead>{monthlyPool && !pool.funded ? "Share" : "Projected share"}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {leaders.map((leader) => {
              const reviewer = reviewers.get(leader.actor.id);
              return (
                <TableRow key={leader.actor.id}>
                  <TableCell className="font-mono tabular-nums">#{leader.rank}</TableCell>
                  <TableCell>
                    <a href={`/contributors/${encodeURIComponent(leader.actor.login)}`} className={linkClass}>
                      <Avatar name={leader.actor.login} src={leader.actor.avatarUrl} />
                      <span className="flex flex-col">
                        <strong>{leader.actor.login}</strong>
                        <small className="text-xs text-muted-foreground">{leader.acceptedOutcomeCount} accepted</small>
                      </span>
                    </a>
                  </TableCell>
                  <TableCell>
                    <strong className="font-mono tabular-nums">{leader.points.toLocaleString("en-US")}</strong>
                    {reviewer ? (
                      <span className="block" title="Review points">
                        <Status presentation={{ tone: "Neutral", icon: "Eye", label: reviewer.reviewPoints.toLocaleString("en-US") }} />
                        <span className="sr-only"> review points</span>
                      </span>
                    ) : null}
                    {leader.penaltyPoints > 0 ? (
                      <span className="block" title="Slopbot penalty">
                        <Status presentation={{ tone: "Negative", icon: "Alert", label: `−${leader.penaltyPoints.toLocaleString("en-US")}` }} />
                        <span className="sr-only"> point Slopbot penalty</span>
                      </span>
                    ) : null}
                  </TableCell>
                  <TableCell>
                    <strong className="font-mono tabular-nums">
                      <RewardValue view={view} leader={leader} project={project} funded={pool.funded} />
                    </strong>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
    </section>
  );
}
