// spec/frontend/projections.md, "An external prize's standing freezes at its deadline and gives its founder nothing"; spec/points/window.md, "An external prize's event standing is stored once, after its deadline and on complete data, and never changes"
import type { EventStanding } from "@repo/points/client";
import { EmptyState, PageHeader, Status, Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@repo/ui";
import { CalendarDays } from "lucide-react";
import type { ReactNode } from "react";
import { pageShellClass } from "../../app/PageShell.tsx";
import { eventStandingRows, type ProjectTerms } from "../../projections/projectView.ts";
import { formatMonth, type ShownProject } from "../projects/index.ts";
import { percentText } from "./labels.ts";
import { contributionWindowText } from "./stages.ts";

const linkClass = "text-primary underline underline-offset-4 hover:decoration-2";

type EventStandingViewProps = { project: ShownProject; terms: ProjectTerms; cycleId: string; standing: EventStanding; children: ReactNode };

export function EventStandingView({ project, terms, cycleId, standing, children }: EventStandingViewProps) {
  const rows = eventStandingRows(terms, standing.contributors);
  return (
    <main className={pageShellClass("lg", "8", "py-12")} data-ui-reveal="">
      <PageHeader
        icon={<CalendarDays aria-hidden />}
        title={`${project.name} · ${formatMonth(cycleId)}`}
        eyebrow={<a href={`/projects/${project.slug}`} className={linkClass}>{project.name}</a>}
        lead={contributionWindowText(standing.startsAt, standing.deadlineAt)}
      >
        <Status className="mt-4 self-start" presentation={{ tone: "Neutral", icon: "Clock", label: "Final standing" }} />
      </PageHeader>
      <p>External prize · not paid by Slop</p>
      {children}
      {rows.length === 0 ? (
        <EmptyState title="No accepted work" />
      ) : (
        <Table label={`${project.name} final standing`}>
          <TableCaption visuallyHidden>{project.name} final standing</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead>Rank</TableHead>
              <TableHead>Contributor</TableHead>
              <TableHead>Points</TableHead>
              <TableHead>Share</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.githubId}>
                <TableCell className="font-mono tabular-nums">#{row.rank}</TableCell>
                <TableCell><a href={`/contributors/${encodeURIComponent(row.login)}`} className={linkClass}>{row.login}</a></TableCell>
                <TableCell className="font-mono tabular-nums">{row.points.toLocaleString("en-US")}</TableCell>
                <TableCell>{row.earns ? <span className="font-mono tabular-nums">{percentText(row.sharePartsPerMillion)} share</span> : <Status presentation={{ tone: "Neutral", icon: "Ban", label: "Excluded" }} />}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </main>
  );
}
