// spec/frontend/recordPages.md, "Story: See what members earned each month"; spec/frontend/recordPages.md, "A member's row shows their name only when they chose to be named, and every other row is unnamed and still counted"; spec/frontend/recordPages.md, "A failed record read shows unavailable with retry and never empty receipts, and remount drops pending answers"
import { Alert, Button, ExternalLink, Metric, MetricGrid, PageHeader, Skeleton, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@repo/ui";
import { retryOnce, useOnce } from "../../app/hooks.ts";
import { PageShell } from "../../app/PageShell.tsx";
import type { PageRuntime } from "../../app/runtime.vibe";
import { type BoardAmount, type BoardMonth, loadEarningsBoard } from "../../reads/earningsBoard.vibe";
import { formatMonth } from "../projects/summary.ts";
import { recordProjectHref, useRegistryBoot } from "./recordProjectLink.ts";
import type { RegistryBoot } from "../../reads/registry.vibe";

const link = "text-primary underline underline-offset-4";

export function centsText(cents: number): string {
  const rounded = Math.round(cents);
  const sign = rounded < 0 ? "-" : "";
  const absolute = Math.abs(rounded);
  const whole = String(Math.floor(absolute / 100)).replace(/\B(?=(\d{3})+(?!\d))/gu, ",");
  const fraction = String(absolute % 100).padStart(2, "0");
  return fraction === "00" ? `${sign}${whole}` : `${sign}${whole}.${fraction}`;
}

const paid = (amounts: ReadonlyArray<BoardAmount>) => amounts.map((amount) => `${centsText(amount.cents)} ${amount.asset}`).join(" · ");
const largest = (amounts: ReadonlyArray<BoardAmount>) => amounts.reduce((sum, amount) => sum + amount.cents, 0);

function MonthSection({ month, boot }: { month: BoardMonth; boot: RegistryBoot | undefined }) {
  const title = formatMonth(month.month);
  const members = [...month.members].sort((a, b) => largest(b.amounts) - largest(a.amounts) || a.name.localeCompare(b.name));
  const projects = [...month.projects].sort((a, b) => largest(b.amounts) - largest(a.amounts) || a.project.localeCompare(b.project));
  return (
    <section id={month.month} aria-labelledby={`${month.month}-title`} className="flex flex-col gap-4">
      <h2 id={`${month.month}-title`} className="text-lg font-semibold text-foreground">{title}</h2>
      <MetricGrid>
        {month.totals.map((total) => (
          <Metric key={total.asset} label={`Paid in ${total.asset}`} value={centsText(total.cents)} />
        ))}
        <Metric label="People paid" value={month.people} />
      </MetricGrid>
      <Table label={`${title}: members`}>
        <TableHeader>
          <TableRow>
            <TableHead>Member</TableHead>
            <TableHead className="text-right">Received</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {members.map((member) => (
            <TableRow key={member.key}>
              <TableCell className="whitespace-nowrap">
                {member.name === "" ? <span className="text-muted-foreground">Not named</span> : <ExternalLink href={`https://github.com/${encodeURIComponent(member.name)}`}>{member.name}</ExternalLink>}
              </TableCell>
              <TableCell className="text-right font-mono text-xs whitespace-nowrap tabular-nums">{paid(member.amounts)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <Table label={`${title}: projects`}>
        <TableHeader>
          <TableRow>
            <TableHead>Project</TableHead>
            <TableHead className="text-right">People</TableHead>
            <TableHead className="text-right">Paid</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {projects.map((project) => (
            <TableRow key={project.projectId}>
              <TableCell className="whitespace-nowrap">
                <a href={recordProjectHref(boot, project.projectId)} className={link}>{project.project}</a>
              </TableCell>
              <TableCell className="text-right tabular-nums">{project.people}</TableCell>
              <TableCell className="text-right font-mono text-xs whitespace-nowrap tabular-nums">{paid(project.amounts)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </section>
  );
}

export function EarningsBoardPage({ runtime }: { runtime: PageRuntime }) {
  const state = useOnce(runtime, "earnings-board", () => loadEarningsBoard());
  const boot = useRegistryBoot(runtime);
  return (
    <PageShell width="lg" gap="6">
      <PageHeader title="Earnings board" />
      {state.status === "running" ? (
        <Skeleton shape="table" label="Loading the earnings board" />
      ) : state.status === "failed" ? (
        <Alert variant="destructive" action={<Button variant="outline" size="sm" onClick={() => retryOnce(runtime, "earnings-board")}>Try again</Button>}>
          The earnings board could not be loaded. Please try again shortly.
        </Alert>
      ) : state.value.months.length === 0 ? (
        <p className="text-sm text-muted-foreground">The first month appears here when a project pays an outside contributor.</p>
      ) : (
        <div data-ui-reveal="" className="flex flex-col gap-8">
          <p className="text-sm text-muted-foreground">
            Paid to members each month, from the <a href="/receipts" className={link}>receipts</a>. A member&apos;s name shows only if they turned it on in <a href="/account#earnings-board" className={link}>Settings</a>.
          </p>
          {state.value.months.map((month) => <MonthSection key={month.month} month={month} boot={boot} />)}
        </div>
      )}
    </PageShell>
  );
}
