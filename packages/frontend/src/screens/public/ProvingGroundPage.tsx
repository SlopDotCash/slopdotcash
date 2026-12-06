// spec/backend/evaluationOptIn.md, "A project accepts evaluation runs only after its owner saved Yes"; spec/contributor/evaluationRun.md, "The public evaluation feed lists every author-opened pull request on a marked run"; spec/frontend/recordPages.md, "A failed record read shows unavailable with retry and never empty receipts, and remount drops pending answers"
import { Alert, Button, Metric, MetricGrid, PageHeader, Skeleton, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@repo/ui";
import { FlaskConical } from "lucide-react";
import { retryOnce, useOnce } from "../../app/hooks.ts";
import { PageShell } from "../../app/PageShell.tsx";
import type { PageRuntime } from "../../app/runtime.vibe";
import { loadProvingGround, pilotTargetProjects } from "../../reads/provingGround.vibe";
import { Chip } from "../admin/parts.tsx";

const link = "text-primary underline underline-offset-4";

const pilotConditions = [
  {
    title: "1. Maintainers opt in before any run",
    detail: "No evaluation pull request is opened on a project unless its current published revision has saved evaluationRuns: true. New projects start out by default.",
  },
  {
    title: "2. Maintainers are paid for each review decision",
    detail: "Every merge or reject decision on an evaluation pull request pays a fixed flat fee independent of verdict, funded through a review fund.",
  },
  {
    title: "3. Public method, projects, and sample sizes",
    detail: "Opted-in projects, sample sizes from the public evaluation feed, and payment terms are published beside results. Evaluation pull requests carry the slopbot:evaluation label and earn zero ordinary Points.",
  },
] as const;

export function ProvingGroundPage({ runtime }: { runtime: PageRuntime }) {
  const state = useOnce(runtime, "proving-ground", () => loadProvingGround());
  return (
    <PageShell width="lg" gap="6">
      <PageHeader title="Proving ground" icon={<FlaskConical aria-hidden />} />
      <section aria-labelledby="pilot-conditions-title" className="flex flex-col gap-4 rounded-lg border border-border bg-card p-6">
        <h2 id="pilot-conditions-title" className="text-lg font-semibold text-foreground">
          Pilot conditions
        </h2>
        <ol className="grid gap-4 md:grid-cols-3">
          {pilotConditions.map((condition) => (
            <li key={condition.title} className="flex flex-col gap-2 rounded-md border border-border bg-background p-4">
              <strong className="text-sm font-semibold text-foreground">{condition.title}</strong>
              <p className="text-sm leading-prose text-muted-foreground">{condition.detail}</p>
            </li>
          ))}
        </ol>
      </section>
      {state.status === "running" ? (
        <Skeleton shape="table" label="Loading proving ground data" />
      ) : state.status === "failed" ? (
        <Alert variant="destructive" action={<Button variant="outline" size="sm" onClick={() => retryOnce(runtime, "proving-ground")}>Try again</Button>}>
          Proving ground data could not be loaded. Please try again shortly.
        </Alert>
      ) : (
        <div data-ui-reveal="" className="flex flex-col gap-6">
          <MetricGrid>
            <Metric label="Opted-in projects" value={`${state.value.optedInProjects.length} / ${pilotTargetProjects}`} />
            <Metric label="Evaluation pull requests" value={state.value.feedAvailable ? state.value.totalEvaluationPullRequests : "Unavailable"} />
            <Metric label="Recorded evaluation runs" value={state.value.feedAvailable ? state.value.totalEvaluationRuns : "Unavailable"} />
          </MetricGrid>
          {!state.value.feedAvailable ? (
            <Alert variant="destructive" action={<Button variant="outline" size="sm" onClick={() => retryOnce(runtime, "proving-ground")}>Try again</Button>}>
              The public evaluation feed ({state.value.feedPath}) could not be read. Sample sizes are unavailable until it answers.
            </Alert>
          ) : null}
          <section aria-labelledby="opted-in-projects-title" className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <h2 id="opted-in-projects-title" className="text-lg font-semibold text-foreground">
                Opted-in projects
              </h2>
              <Chip tone={state.value.optedInProjects.length >= pilotTargetProjects ? "Positive" : "Neutral"}>
                {state.value.optedInProjects.length >= pilotTargetProjects ? "Pilot threshold met" : `Needs ${pilotTargetProjects} projects before first lab run`}
              </Chip>
            </div>
            {state.value.optedInProjects.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No registered project has opted in to evaluation runs yet. Maintainers can enable evaluation runs in their project settings.
              </p>
            ) : (
              <Table label="Projects opted in to evaluation runs">
                <TableHeader>
                  <TableRow>
                    <TableHead>Project</TableHead>
                    <TableHead>Repository</TableHead>
                    <TableHead className="text-right">Evaluation PRs</TableHead>
                    <TableHead className="text-right">Runs</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {state.value.optedInProjects.map((project) => (
                    <TableRow key={project.id}>
                      <TableCell className="whitespace-nowrap">
                        <a href={`/projects/${encodeURIComponent(project.slug)}`} className={link}>
                          {project.name}
                        </a>
                      </TableCell>
                      <TableCell className="font-mono text-xs whitespace-nowrap text-muted-foreground">{project.repository || "—"}</TableCell>
                      <TableCell className="text-right font-mono text-xs tabular-nums">{state.value.feedAvailable ? project.evaluationPullRequests : "—"}</TableCell>
                      <TableCell className="text-right font-mono text-xs tabular-nums">{state.value.feedAvailable ? project.evaluationRuns : "—"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
            <p className="text-xs text-muted-foreground">
              Public feed: <a href={state.value.feedPath} className={link}>{state.value.feedPath}</a>
            </p>
          </section>
        </div>
      )}
    </PageShell>
  );
}
