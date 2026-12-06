// spec/frontend/views.md, "Who-builds counts come only from the committed 2026-09-17 snapshot pinned by its digest"; spec/frontend/views.md, "Model outcome statistics aggregate self-reported identities against accepted outcomes and never change a score"; spec/frontend/views.md, "Merge rate tables count opened, merged and closed pull requests per model and per client for a chosen month and hide rows below the sample minimum"
import { useState } from "react";
import { DataState, Disclosure, ExternalLink, Label, Metric, MetricGrid, Select, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@repo/ui";
import { selectedOutcomeMonth } from "../../../gen/frontend__views.ts";
import { formatDateTime } from "../../app/format.ts";
import { SOURCE_REPOSITORY } from "../../platform/site.ts";
import type { MonthlyOutcomeRates, OutcomeRateRow } from "../../projections/statistics.ts";
import type { Shown } from "../home/listing.ts";

export interface WhoBuildsSnapshot {
  readonly generatedAt: string;
  readonly externalReposExMass: number;
  readonly externalPrsExMass: number;
  readonly aiRepoMedianStars: number;
  readonly aiRepoShareUnder10: number;
  readonly cohorts: readonly [{ readonly size: number; readonly classifiable: number; readonly aiPrimary: number; readonly aiExternalPr: number }, ...unknown[]];
  readonly focus: ReadonlyArray<{ readonly area: string; readonly repos: number; readonly prs: number; readonly primaryContributors: number }>;
  readonly recognizable: ReadonlyArray<{ readonly repo: string; readonly prs: number; readonly stars: number }>;
  readonly massAccounts: ReadonlyArray<unknown>;
}

export interface LiveFootprint {
  readonly generatedAt?: string;
  readonly contributors: number;
  readonly windowDays: number;
  readonly scoredEvents: number;
  readonly mergedPullRequests: number;
  readonly mergedPullRequestsWithModel: number;
  readonly minimumSample: number;
  readonly months: ReadonlyArray<MonthlyOutcomeRates>;
}

const count = new Intl.NumberFormat("en-US");
const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 0 });
const outcomeMonthFormat = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
const link = "text-primary underline underline-offset-4 hover:decoration-2";

/** @throws {RangeError} */
function formatMonth(month: string): string {
  return outcomeMonthFormat.format(new Date(`${month}-01T00:00:00.000Z`));
}

/** @throws {RangeError} */
function whoBuildsDateLabel(date: string): string {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
}

/** @throws {never} */
function percentOfRatio(ratio: number): string {
  if (ratio <= 0) return "0%";
  const rounded = Math.round(100 * ratio);
  return rounded === 0 ? "under 1%" : `${rounded}%`;
}

/** @throws {never} */
function percent(part: number, whole: number): string {
  return whole <= 0 ? "0%" : percentOfRatio(part / whole);
}

/** @throws {never} */
function mergeRateLabel(rate: number | null, decided: number): string {
  return rate === null ? `— (n=${count.format(decided)})` : `${percentOfRatio(rate)} (n=${count.format(decided)})`;
}

/** @throws {never} */
function massNote(excluded: number): string {
  return excluded === 0 ? "" : ` · ${count.format(excluded)} mass ${excluded === 1 ? "account" : "accounts"} excluded`;
}

function OutcomeRatesTable({
  headingId,
  title,
  tableLabel,
  subjectHeader,
  emptyUnit,
  monthLabel,
  minimumSample,
  rows,
}: {
  headingId: string;
  title: string;
  tableLabel: string;
  subjectHeader: string;
  emptyUnit: string;
  monthLabel: string;
  minimumSample: number;
  rows: ReadonlyArray<OutcomeRateRow>;
}) {
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h3 id={headingId} className="font-semibold text-foreground">
        {title}
      </h3>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No {emptyUnit} with at least {count.format(minimumSample)} decided pull requests in {monthLabel}.
        </p>
      ) : (
        <Table label={tableLabel}>
          <TableHeader>
            <TableRow>
              <TableHead>{subjectHeader}</TableHead>
              <TableHead className="text-right">Opened</TableHead>
              <TableHead className="text-right">Merged</TableHead>
              <TableHead className="text-right">Closed</TableHead>
              <TableHead className="text-right">Merge rate</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.name}>
                <TableHead scope="row" className="font-mono text-foreground">
                  {row.name}
                </TableHead>
                <TableCell className="text-right font-mono tabular-nums">{count.format(row.opened)}</TableCell>
                <TableCell className="text-right font-mono tabular-nums">{count.format(row.merged)}</TableCell>
                <TableCell className="text-right font-mono tabular-nums">{count.format(row.closed)}</TableCell>
                <TableCell className="text-right font-mono tabular-nums">{mergeRateLabel(row.mergeRate, row.decided)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </section>
  );
}

export type WhoBuildsProps = {
  /** The committed snapshot, quoted only when its digest is the pinned one. */
  snapshot: WhoBuildsSnapshot;
  /** The live leaderboard's footprint and model declarations. */
  live: Shown<LiveFootprint>;
  /** The source branch the pinned files are linked on. */
  branch: string;
};

/** Where the leaderboard's contributors work outside Slop, from the pinned snapshot. */
export function WhoBuilds({ snapshot, live, branch }: WhoBuildsProps) {
  const [requestedMonth, setRequestedMonth] = useState("");
  const [all] = snapshot.cohorts;
  const pinned = (file: string) => `${SOURCE_REPOSITORY}/blob/${branch}/data/who-builds/${snapshot.generatedAt}/${file}`;
  const footprint = live.value;
  const monthIds = footprint?.months.map((entry) => entry.month) ?? [];
  const activeMonth = selectedOutcomeMonth(monthIds, requestedMonth);
  const selected = footprint?.months.find((entry) => entry.month === activeMonth);
  const monthLabel = activeMonth === "" ? "" : formatMonth(activeMonth);
  return (
    <section aria-labelledby="who-builds-heading" className="flex flex-col gap-6">
      <h2 id="who-builds-heading" className="text-xl font-semibold text-foreground">
        Who builds on Slop
      </h2>
      <p className="text-muted-foreground">
        {count.format(all.size)} contributors · {whoBuildsDateLabel(snapshot.generatedAt)}
      </p>
      <DataState
        status={live.status}
        onRetry={live.onRetry}
        updatedAt={footprint?.generatedAt ? <time dateTime={footprint.generatedAt}>{formatDateTime(footprint.generatedAt)}</time> : undefined}
        skeleton={[]}
      />
      <MetricGrid>
        <Metric label="build AI tooling" value={percent(all.aiPrimary, all.classifiable)} detail={`${count.format(all.aiPrimary)} of ${count.format(all.classifiable)} classifiable`} />
        <Metric label="merged into AI repos" value={percent(all.aiExternalPr, all.size)} detail={`${count.format(all.aiExternalPr)} of ${count.format(all.size)}`} />
        {footprint && footprint.scoredEvents > 0 ? (
          <Metric
            label="PRs name model"
            value={percent(footprint.mergedPullRequestsWithModel, footprint.mergedPullRequests)}
            detail={`${count.format(footprint.mergedPullRequestsWithModel)} of ${count.format(footprint.mergedPullRequests)}`}
          />
        ) : null}
      </MetricGrid>
      {footprint && selected !== undefined ? (
        <section aria-labelledby="who-builds-merge-rates-heading" className="flex flex-col gap-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="flex flex-col gap-1">
              <h3 id="who-builds-merge-rates-heading" className="text-lg font-semibold text-foreground">
                Pull request merge rates
              </h3>
              <p className="text-sm text-muted-foreground">
                Minimum {count.format(footprint.minimumSample)} decided PRs · n = merged + closed
              </p>
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="who-builds-outcome-month">Month</Label>
              <Select
                id="who-builds-outcome-month"
                aria-label="Month"
                value={activeMonth}
                onChange={(event) => setRequestedMonth(event.target.value)}
              >
                {footprint.months.map((entry) => (
                  <option key={entry.month} value={entry.month}>
                    {formatMonth(entry.month)}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <OutcomeRatesTable
            headingId="who-builds-model-rates-heading"
            title="Merge rate by model"
            tableLabel={`Merge rate by model for ${monthLabel}`}
            subjectHeader="Model"
            emptyUnit="models"
            monthLabel={monthLabel}
            minimumSample={footprint.minimumSample}
            rows={selected.models}
          />
          <OutcomeRatesTable
            headingId="who-builds-client-rates-heading"
            title="Merge rate by client"
            tableLabel={`Merge rate by client for ${monthLabel}`}
            subjectHeader="Client"
            emptyUnit="clients"
            monthLabel={monthLabel}
            minimumSample={footprint.minimumSample}
            rows={selected.clients}
          />
        </section>
      ) : null}
      <Disclosure summary="Research details">
        <div className="flex flex-col gap-6 pt-2">
          <MetricGrid>
            <Metric label={`outside PRs · ${count.format(snapshot.externalReposExMass)} repos`} value={count.format(snapshot.externalPrsExMass)} detail={`since 1 Jan 2026${massNote(snapshot.massAccounts.length)}`} />
            <Metric label="median AI repo" value={`${count.format(snapshot.aiRepoMedianStars)}★`} detail={`${percentOfRatio(snapshot.aiRepoShareUnder10)} under 10 stars`} />
          </MetricGrid>
          <div className="grid gap-6 lg:grid-cols-2">
            <section aria-labelledby="who-builds-focus-heading" className="flex flex-col gap-3">
              <h3 id="who-builds-focus-heading" className="font-semibold text-foreground">
                What they build elsewhere
              </h3>
              <Table label="Focus areas outside Slop">
                <TableHeader>
                  <TableRow>
                    <TableHead>Primary focus</TableHead>
                    <TableHead className="text-right">People</TableHead>
                    <TableHead className="text-right">Repos</TableHead>
                    <TableHead className="text-right">Merged PRs</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {snapshot.focus
                    .filter((area) => area.primaryContributors > 0)
                    .map((area) => (
                      <TableRow key={area.area}>
                        <TableHead scope="row" className="text-foreground">
                          {area.area}
                        </TableHead>
                        <TableCell className="text-right font-mono tabular-nums">{count.format(area.primaryContributors)}</TableCell>
                        <TableCell className="text-right font-mono tabular-nums">{count.format(area.repos)}</TableCell>
                        <TableCell className="text-right font-mono tabular-nums">{count.format(area.prs)}</TableCell>
                      </TableRow>
                    ))}
                </TableBody>
              </Table>
            </section>
            <section aria-labelledby="who-builds-known-heading" className="flex flex-col gap-3">
              <h3 id="who-builds-known-heading" className="font-semibold text-foreground">
                Notable repos
              </h3>
              <Table label="Well-known repositories outside Slop">
                <TableHeader>
                  <TableRow>
                    <TableHead>Repository</TableHead>
                    <TableHead className="text-right">Stars</TableHead>
                    <TableHead className="text-right">Merged PRs</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {snapshot.recognizable.slice(0, 10).map((row) => (
                    <TableRow key={row.repo}>
                      <TableHead scope="row" className="text-foreground">
                        <ExternalLink className={link} href={`https://github.com/${row.repo}`}>
                          {row.repo}
                        </ExternalLink>
                      </TableHead>
                      <TableCell className="text-right font-mono tabular-nums">{compact.format(row.stars)}</TableCell>
                      <TableCell className="text-right font-mono tabular-nums">{count.format(row.prs)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </section>
          </div>
          {footprint && footprint.scoredEvents > 0 ? (
            <MetricGrid>
              <Metric label={`active · ${footprint.windowDays}d`} value={count.format(footprint.contributors)} />
            </MetricGrid>
          ) : null}
        </div>
      </Disclosure>
      <p className="text-sm text-muted-foreground">
        <ExternalLink className={link} href={pinned("snapshot.json")}>
          Snapshot
        </ExternalLink>
        {" · "}
        <ExternalLink className={link} href={pinned("METHOD.md")}>
          Method
        </ExternalLink>
      </p>
    </section>
  );
}
