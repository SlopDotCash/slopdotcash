// spec/points/seasons.md, "Story: Rank a season by accepted-work Points"; spec/frontend/projections.md, "A public ranking leaves out the owner accounts and ranks everyone else among themselves"; spec/points/seasons.md, "Story: Compare models and clients over a season"; spec/points/seasons.md, "Story: Split a shared season pool with a per-project cap"; spec/frontend/recordPages.md, "A failed record read shows unavailable with retry and never empty receipts, and remount drops pending answers"
import { defaultSeasonCapBasisPoints, type ToolRow } from "@repo/points/kernels/seasons";
import { Alert, Button, Metric, MetricGrid, PageHeader, Skeleton, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@repo/ui";
import { Trophy } from "lucide-react";
import { retryOnce, useOnce } from "../../app/hooks.ts";
import { PageShell } from "../../app/PageShell.tsx";
import { noRankedContributorsText } from "../../../gen/frontend__projections.ts";
import { publicStandings } from "../../projections/standings.ts";
import type { PageRuntime } from "../../app/runtime.vibe";
import { loadSeasons, type SeasonTable } from "../../reads/seasons.vibe";
import { Chip } from "../admin/parts.tsx";
import { formatMonth } from "../projects/summary.ts";

const link = "text-primary underline underline-offset-4";

function formatRate(bps: number | null): string {
  return bps === null ? "—" : `${(bps / 100).toFixed(1)}%`;
}

function coverageLabel(coverage: SeasonTable["tools"]["coverage"]): string {
  switch (coverage) {
    case "CoverageComplete":
      return "Complete";
    case "CoveragePartial":
      return "Partial window";
    case "CoverageUnavailable":
      return "Unavailable";
    default: {
      const _exhaustive: never = coverage;
      return _exhaustive;
    }
  }
}

function ToolTable({ title, heading, rows }: { title: string; heading: string; rows: ReadonlyArray<ToolRow> }) {
  if (rows.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No {heading.toLowerCase()} has reached the minimum decided sample in this snapshot window.
      </p>
    );
  }
  return (
    <Table label={title}>
      <TableHeader>
        <TableRow>
          <TableHead className="w-16">Rank</TableHead>
          <TableHead>{heading}</TableHead>
          <TableHead className="text-right">Points</TableHead>
          <TableHead className="text-right">Merged</TableHead>
          <TableHead className="text-right">Decided</TableHead>
          <TableHead className="text-right">Merge rate</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.name}>
            <TableCell className="font-mono text-xs tabular-nums">{row.rank}</TableCell>
            <TableCell className="font-mono text-xs whitespace-nowrap">{row.name}</TableCell>
            <TableCell className="text-right font-mono text-xs tabular-nums">{row.points.toLocaleString("en-US")}</TableCell>
            <TableCell className="text-right font-mono text-xs tabular-nums">{row.merged}</TableCell>
            <TableCell className="text-right font-mono text-xs tabular-nums">{row.decided}</TableCell>
            <TableCell className="text-right font-mono text-xs tabular-nums">{formatRate(row.mergeRateBps)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function SeasonSection({ table }: { table: SeasonTable }) {
  const members = publicStandings(table.members);
  const span = table.season.fromMonth === table.season.throughMonth
    ? formatMonth(table.season.fromMonth)
    : `${formatMonth(table.season.fromMonth)} – ${formatMonth(table.season.throughMonth)}`;
  return (
    <section id={table.season.id} aria-labelledby={`${table.season.id}-title`} className="flex flex-col gap-6 rounded-lg border border-border bg-card p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={`${table.season.id}-title`} className="text-xl font-semibold text-foreground">
          {table.season.theme}
        </h2>
        <span className="font-mono text-xs text-muted-foreground">{table.season.id} · {span}</span>
      </div>
      <MetricGrid>
        <Metric label="Opted-in projects" value={table.projects.length} />
        <Metric label="Ranked members" value={members.length} />
        <Metric label="Per-project cap rule" value={`${defaultSeasonCapBasisPoints / 100}%`} />
      </MetricGrid>
      <div className="flex flex-wrap gap-2">
        {table.projects.map((project) => (
          <a key={project.projectId} href={`/projects/${encodeURIComponent(project.projectId)}`} className={link}>
            <Chip>{project.projectId} · rev {project.revision}</Chip>
          </a>
        ))}
      </div>
      <div className="flex flex-col gap-3">
        <h3 className="text-base font-semibold text-foreground">Standings by accepted-work Points</h3>
        {members.length === 0 ? (
          <p className="text-sm text-muted-foreground">{table.members.length > 0 ? noRankedContributorsText : "No accepted-work Points recorded for opted-in projects in this season yet."}</p>
        ) : (
          <Table label={`${table.season.id}: contributors ranked by Points`}>
            <TableHeader>
              <TableRow>
                <TableHead className="w-16">Rank</TableHead>
                <TableHead>Contributor</TableHead>
                <TableHead className="text-right">Points</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {members.map((member) => (
                <TableRow key={member.actor.id}>
                  <TableCell className="font-mono text-xs tabular-nums">{member.rank}</TableCell>
                  <TableCell className="whitespace-nowrap">
                    {member.actor.login === "" ? (
                      <span className="font-mono text-xs text-muted-foreground">{member.actor.id}</span>
                    ) : (
                      <a href={`/contributors/${encodeURIComponent(member.actor.login)}`} className={link}>
                        {member.actor.login}
                      </a>
                    )}
                  </TableCell>
                  <TableCell className="text-right font-mono text-xs tabular-nums">{member.points.toLocaleString("en-US")}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <h3 className="text-base font-semibold text-foreground">Models and clients</h3>
          <Chip tone={table.tools.coverage === "CoverageComplete" ? "Positive" : "Caution"}>{coverageLabel(table.tools.coverage)}</Chip>
        </div>
        {table.tools.coverage === "CoverageUnavailable" ? (
          <p className="text-sm text-muted-foreground">Pull-request outcomes are unavailable in this snapshot.</p>
        ) : (
          <div className="flex flex-col gap-6">
            <ToolTable title={`${table.season.id}: models`} heading="Model" rows={table.tools.models} />
            <ToolTable title={`${table.season.id}: clients`} heading="Client" rows={table.tools.clients} />
          </div>
        )}
      </div>
    </section>
  );
}

export function SeasonsPage({ runtime }: { runtime: PageRuntime }) {
  const state = useOnce(runtime, "seasons", () => loadSeasons());
  return (
    <PageShell width="lg" gap="6">
      <PageHeader title="Seasons" icon={<Trophy aria-hidden />} />
      {state.status === "running" ? (
        <Skeleton shape="table" label="Loading seasons" />
      ) : state.status === "failed" ? (
        <Alert variant="destructive" action={<Button variant="outline" size="sm" onClick={() => retryOnce(runtime, "seasons")}>Try again</Button>}>
          Seasons could not be loaded. Please try again shortly.
        </Alert>
      ) : state.value.tables.length === 0 ? (
        <section aria-label="No active season" className="flex flex-col gap-4 rounded-lg border border-border bg-card p-6">
          <MetricGrid>
            <Metric label="Published seasons" value={0} />
            <Metric label="Ranking basis" value="Points" />
            <Metric label="Per-project cap rule" value={`${defaultSeasonCapBasisPoints / 100}%`} />
          </MetricGrid>
          <p className="text-sm leading-prose text-muted-foreground">
            No season is published yet. Project owners opt in from their project settings so no project receives season traffic without choosing it. When a season opens, this page ranks opted-in work by accepted-work Points (never pull-request count) alongside declared model and client tables from the public Points journal.
          </p>
        </section>
      ) : (
        <div data-ui-reveal="" className="flex flex-col gap-8">
          {state.value.tables.map((table) => <SeasonSection key={table.season.id} table={table} />)}
        </div>
      )}
    </PageShell>
  );
}
