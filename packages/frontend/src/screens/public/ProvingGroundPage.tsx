// spec/backend/evaluationOptIn.md, "A project accepts evaluation runs only after its owner saved Yes"; spec/contributor/evaluationRun.md, "The public evaluation feed lists every author-opened pull request on a marked run"; spec/contributor/evaluationRun.md, "The proving-ground page counts each project's evaluation pull requests as merged, rejected or open"; spec/settlement/reviewFund.md, "Story: Pay a flat fee for each qualifying review decision"; spec/frontend/recordPages.md, "A failed record read shows unavailable with retry and never empty receipts, and remount drops pending answers"
import { parseBaseUnits } from "@repo/settlement/kernels/amounts";
import { Alert, Button, Metric, MetricGrid, PageHeader, Skeleton, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@repo/ui";
import { FlaskConical } from "lucide-react";
import { retryOnce, useOnce } from "../../app/hooks.ts";
import { PageShell } from "../../app/PageShell.tsx";
import type { PageRuntime } from "../../app/runtime.vibe";
import { formatAssetAmount, networkLabel } from "../../kernels/assetText.ts";
import { loadProvingGround, pilotTargetProjects, type ProvingGroundPaymentTerms, type PublishedReviewFundTerms } from "../../reads/provingGround.vibe";

const link = "text-primary underline underline-offset-4";

const pilotConditions = [
  {
    title: "1. Maintainers opt in first",
    detail: "No evaluation pull request is opened unless the project's current published revision saved evaluationRuns: true. New projects start out by default.",
  },
  {
    title: "2. Flat pay per review decision",
    detail: "Every qualifying merge or reject decision on an evaluation pull request earns the same fixed flat fee independent of verdict, funded through a review fund.",
  },
  {
    title: "3. Public method and records",
    detail: "Opted-in projects, sample sizes and merge decisions from the public evaluation feed, and active review-fund payment terms are published here. Evaluation pull requests carry slopbot:evaluation and earn zero ordinary Points.",
  },
] as const;

function formatTermsAmount(base: string, fund: PublishedReviewFundTerms): string {
  const parsed = parseBaseUnits(base);
  if (parsed === undefined) return base;
  return formatAssetAmount(parsed, { network: fund.network, assetAddress: fund.assetAddress, assetDecimals: fund.assetDecimals });
}

function PaymentTermsCell({ terms }: { terms: ProvingGroundPaymentTerms }) {
  switch (terms.kind) {
    case "none":
      return <span className="text-xs text-muted-foreground">No active review fund</span>;
    case "unavailable":
      return <span className="text-xs text-warn">Unavailable</span>;
    case "published":
      return (
        <ul className="flex flex-col gap-1 text-xs">
          {terms.funds.map((fund) => (
            <li key={fund.fundId}>
              <span className="font-mono tabular-nums text-foreground">{formatTermsAmount(fund.feePerDecisionBase, fund)}/decision</span>
              <span className="text-muted-foreground">
                {" "}· cap {formatTermsAmount(fund.maintainerCapBase, fund)} · budget {formatTermsAmount(fund.monthlyBudgetBase, fund)}/mo · {fund.sponsorName} ({networkLabel(fund.network)}, from {fund.effectiveFromPeriod})
              </span>
            </li>
          ))}
        </ul>
      );
    default: {
      const _exhaustive: never = terms;
      return _exhaustive;
    }
  }
}

export function metricCount(value: number, available: boolean, truncated: boolean): number | string {
  if (!available || !Number.isSafeInteger(value) || value < 0) return "Unavailable";
  return truncated ? `${value}+` : value;
}

export function ProvingGroundPage({ runtime }: { runtime: PageRuntime }) {
  const state = useOnce(runtime, "proving-ground", () => loadProvingGround());
  return (
    <PageShell width="lg" gap="6">
      <PageHeader title="Proving ground" icon={<FlaskConical aria-hidden />} />
      <section aria-labelledby="pilot-method-title" className="flex flex-col gap-4 rounded-lg border border-border bg-card p-6">
        <h2 id="pilot-method-title" className="text-lg font-semibold text-foreground">
          Pilot method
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
            <Metric label="Evaluation pull requests" value={metricCount(state.value.totalEvaluationPullRequests, state.value.feedAvailable, state.value.feedTruncated)} />
            <Metric label="Recorded evaluation runs" value={metricCount(state.value.totalEvaluationRuns, state.value.feedAvailable, state.value.feedTruncated)} />
          </MetricGrid>
          {!state.value.feedAvailable ? (
            <Alert variant="destructive" action={<Button variant="outline" size="sm" onClick={() => retryOnce(runtime, "proving-ground")}>Try again</Button>}>
              The public evaluation feed ({state.value.feedPath}) could not be read. Sample sizes and results are unavailable until it answers.
            </Alert>
          ) : state.value.feedTruncated ? (
            <Alert variant="warn">
              The public evaluation feed exceeded the page limit; displayed sample sizes and results are incomplete. Read the full paginated feed at{" "}
              <a href={state.value.feedPath} className={link}>{state.value.feedPath}</a>.
            </Alert>
          ) : null}
          <section aria-labelledby="opted-in-projects-title" className="flex flex-col gap-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="opted-in-projects-title" className="text-lg font-semibold text-foreground">
                Opted-in projects
              </h2>
              <span className={state.value.optedInProjects.length >= pilotTargetProjects ? "text-xs font-semibold text-ok" : "text-xs text-muted-foreground"}>
                {state.value.optedInProjects.length >= pilotTargetProjects ? "Pilot threshold met" : `Needs ${pilotTargetProjects} projects before first lab run`}
              </span>
            </div>
            {state.value.optedInProjects.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No registered project has opted in to evaluation runs yet. Maintainers can enable evaluation runs in project settings.
              </p>
            ) : (
              <Table label="Projects opted in to evaluation runs">
                <TableHeader>
                  <TableRow>
                    <TableHead>Project</TableHead>
                    <TableHead>Repositories</TableHead>
                    <TableHead>Payment terms</TableHead>
                    <TableHead className="text-right">Evaluation PRs</TableHead>
                    <TableHead className="text-right">Merged</TableHead>
                    <TableHead className="text-right">Rejected</TableHead>
                    <TableHead className="text-right">Open</TableHead>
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
                      <TableCell className="font-mono text-xs text-muted-foreground">
                        {project.repositories.length === 0 ? "—" : project.repositories.join(", ")}
                      </TableCell>
                      <TableCell>
                        <PaymentTermsCell terms={project.paymentTerms} />
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs tabular-nums">{state.value.feedAvailable ? project.evaluationPullRequests : "—"}</TableCell>
                      {(["merged", "rejected", "open"] as const).map((result) => (
                        <TableCell key={result} className="text-right font-mono text-xs tabular-nums">{project.results?.[result] ?? "—"}</TableCell>
                      ))}
                      <TableCell className="text-right font-mono text-xs tabular-nums">{state.value.feedAvailable ? project.evaluationRuns : "—"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
            <p className="text-xs text-muted-foreground">
              A project is listed while it is opted in, with or without runs. Each run&apos;s author reported its pull requests; these counts do not check their repository or timing. Merged and rejected are what GitHub reported; rejected means closed without a merge, whoever closed it. Every other listed pull request counts as open.
            </p>
            <p className="text-xs text-muted-foreground">
              Public feed: <a href={state.value.feedPath} className={link}>{state.value.feedPath}</a> ·{" "}
              <a href="/api/v1/projects" className={link}>Project registry</a> ·{" "}
              <a href="/how-it-works" className={link}>How Slop works</a>
            </p>
          </section>
        </div>
      )}
    </PageShell>
  );
}
