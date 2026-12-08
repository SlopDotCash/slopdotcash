// spec/frontend/presentation.md, "Settings keeps wallet and email controls expanded without account navigation tabs"
import { Alert, Button, EmptyState, Skeleton, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@repo/ui";
import { Cause, Exit } from "effect";
import { useState } from "react";
import { retryOnce, usePrivateOnce } from "../../app/hooks.ts";
import type { PageRuntime } from "../../app/runtime.vibe";
import { loadTraceListing, type TraceDoubling, type TraceListing, type TraceRow, type TraceTermsVersion } from "../../flows/account/traceCollection.vibe";
import { formatDate } from "../projects/summary.ts";

const countFormat = new Intl.NumberFormat("en-US");

const termsLabels: Readonly<Record<TraceTermsVersion, string>> = {
  "private-trace-v1": "v1",
  "private-trace-v2": "v2",
  "private-trace-v3": "v3",
  "private-trace-v4": "v4",
};

const doublingLabels: Readonly<Record<TraceDoubling, string>> = {
  eligible: "Qualifies (checked at merge)",
  older_terms: "Not eligible: uploaded under earlier terms",
  not_checked: "Not eligible: not checked",
  no_pull_request: "Not eligible: no pull request recorded",
  several_pull_requests: "Not eligible: more than one pull request",
  duplicate_trace: "Not eligible: same file as an earlier trace",
  pull_request_closed: "Not eligible: pull request closed",
  not_session_export: "Not eligible: not a session record",
  unknown_cleaner: "Not eligible: unknown session cleaner",
  identity_mismatch: "Not eligible: model or client differs from the run",
  repository_mismatch: "Not eligible: different repository",
  invalid_window: "Not eligible: session times missing or after upload",
  missing_commit: "Not eligible: no end commit recorded",
  too_few_events: "Not eligible: no agent work recorded",
};

const outcomeLabels = { merged: "Merged", closed: "Closed" } as const;

function PullRequestOutcome({ trace }: { trace: TraceRow }) {
  const label = trace.pullRequest === null ? "Not recorded" : `${outcomeLabels[trace.pullRequest.outcome]} ${formatDate(trace.pullRequest.at)}`;
  if (trace.pullRequestUrl === null) return <>{label}</>;
  return (
    <a href={trace.pullRequestUrl} className="text-primary underline underline-offset-4 hover:decoration-2">
      {label}
    </a>
  );
}

function failureMessage(cause: Cause.Cause<unknown>): string {
  const failure = Cause.squash(cause);
  if (typeof failure === "object" && failure !== null && "message" in failure && typeof failure.message === "string") return failure.message;
  return "Your traces could not be loaded.";
}

function TracesList({ listing, busy, onMore }: { listing: TraceListing; busy: boolean; onMore: () => void }) {
  const { totals, traces, nextCursor } = listing;
  if (totals.traces === 0) return <EmptyState title="No traces yet" />;
  return (
    <>
      <p className="text-xs text-muted-foreground">
        Your traces ({countFormat.format(totals.traces)}) · qualifying {countFormat.format(totals.eligible)}
      </p>
      <div className="overflow-x-auto">
        <Table label="Finalized traces">
          <TableHeader>
            <TableRow>
              <TableHead>Project</TableHead>
              <TableHead>Model</TableHead>
              <TableHead>Terms</TableHead>
              <TableHead>Finalized</TableHead>
              <TableHead>Pull request</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {traces.map((trace) => (
              <TableRow key={trace.runId}>
                <TableCell>{trace.projectId}</TableCell>
                <TableCell className="font-mono text-xs">{trace.provider}/{trace.model}</TableCell>
                <TableCell className="text-xs text-muted-foreground">{termsLabels[trace.termsVersion]}</TableCell>
                <TableCell className="text-xs text-muted-foreground">{formatDate(trace.finalizedAt)}</TableCell>
                <TableCell className="text-xs">
                  <PullRequestOutcome trace={trace} />
                </TableCell>
                <TableCell className="text-xs">{doublingLabels[trace.doubling]}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {nextCursor !== null ? (
        <div>
          <Button variant="outline" size="sm" disabled={busy} onClick={onMore}>
            More
          </Button>
        </div>
      ) : null}
    </>
  );
}

export function TraceCollection({ runtime, githubId }: { runtime: PageRuntime; githubId: string }) {
  const key = `trace-collection:${githubId}`;
  const loaded = usePrivateOnce(runtime, key, () => loadTraceListing(githubId));
  const [more, setMore] = useState<TraceListing | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const lead = (
    <p className="text-sm text-muted-foreground">
      Upload the agent session with your pull request. From the 2026-12 reward month, a qualifying session doubles your own accepted-work Points for that pull request.{" "}
      <a href="/protocol/private-trace-v4.md" className="text-primary underline underline-offset-4 hover:decoration-2">
        Terms
      </a>
    </p>
  );

  if (loaded.status === "running") {
    return (
      <div className="flex flex-col gap-4 rounded-lg border border-border bg-card p-4">
        {lead}
        <Skeleton shape="table" count={3} label="Loading your traces" />
      </div>
    );
  }
  if (loaded.status === "failed") {
    return (
      <div className="flex flex-col gap-4 rounded-lg border border-border bg-card p-4">
        {lead}
        <Alert variant="destructive" action={<Button variant="outline" size="sm" onClick={() => retryOnce(runtime, key)}>Retry</Button>}>
          {loaded.message}
        </Alert>
      </div>
    );
  }

  const listing = more ?? (loaded.status === "done" ? loaded.value : null);
  if (listing === null) return null;

  const loadMore = async () => {
    if (busy || listing.nextCursor === null) return;
    setBusy(true);
    setError(null);
    const exit = await runtime.runPromiseExit(loadTraceListing(githubId, listing.nextCursor));
    if (Exit.isSuccess(exit)) setMore({ ...exit.value, traces: [...listing.traces, ...exit.value.traces] });
    else setError(failureMessage(exit.cause));
    setBusy(false);
  };

  return (
    <div className="flex flex-col gap-4 rounded-lg border border-border bg-card p-4">
      {lead}
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      <TracesList listing={listing} busy={busy} onMore={() => void loadMore()} />
    </div>
  );
}
