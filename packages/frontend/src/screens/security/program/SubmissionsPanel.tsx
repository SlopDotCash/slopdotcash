// spec/frontend/drafts.md, "Submitted report text is kept only while its submission can still be sent and is erased on sign-out"; spec/security/forwarding.md, "Each request uses its own exact row revision and a reporter-only v1 grant"
import { Alert, Button, DataState, Status } from "@repo/ui";
import { RotateCcw } from "lucide-react";
import { Fragment, type ReactNode } from "react";
import type { SubmissionView } from "@repo/security/client";
import { grantErrors } from "../../../flows/security/intake.vibe";
import { RowsSkeleton } from "../../inbox/InboxItem.tsx";
import { type CaseSummary, orderedSubmissions, shownSubmissions } from "./summary.ts";

export type SubmissionList =
  | { readonly status: "loading" }
  | { readonly status: "failed"; readonly message: string }
  | { readonly status: "ready"; readonly submissions: ReadonlyArray<SubmissionView>; readonly authorityUnavailable: boolean; readonly refreshError: string | null };

export type SubmissionsPanelProps = {
  list: SubmissionList;
  /** The reporter's cases, which name each report's next step and award. */
  cases: ReadonlyArray<CaseSummary>;
  /** The report a link points at, shown first even when it was abandoned. */
  focusId: string | null;
  /** The code GitHub's authorization callback returned, when it failed. */
  grantError: string | null;
  /** Whether a report is shown under the current filter, given its case. */
  shows?: (record: CaseSummary | undefined) => boolean;
  onRefresh: () => void;
  /** One report, as `SubmissionEntry` shows it: its row and, when open, what lies below it. */
  entry: (submission: SubmissionView, caseRecord: CaseSummary | undefined, focused: boolean) => ReactNode;
  /** Controls beside the heading, such as the maintainer's filter. */
  controls?: ReactNode;
  /** Rows of the cases no listed report already shows. */
  caseRows?: ReactNode;
  /** Whether a case is listed in `caseRows`. */
  hasCaseRows?: boolean;
  /** What stands in for an empty list; nothing by default. */
  empty?: ReactNode;
};

function Refresh({ label, onRefresh }: { label: string; onRefresh: () => void }) {
  return (
    <Button variant="link" aria-label={label} title={label} onClick={onRefresh}>
      <RotateCcw aria-hidden className="size-4" />
    </Button>
  );
}

const everyReport = () => true;

/** `#security-submissions`: the private reports, the linked one first, then those that need the viewer, then the cases no report shows, all in one list. */
export function SubmissionsPanel({ list, cases, focusId, grantError, shows = everyReport, onRefresh, entry, controls, caseRows, hasCaseRows = false, empty = null }: SubmissionsPanelProps) {
  if (list.status === "loading") return <DataState status="Loading" skeleton={<RowsSkeleton rows={2} />} />;
  if (list.status === "failed")
    return (
      <>
        <Alert
          variant="destructive"
          action={
            <Button variant="link" onClick={onRefresh}>
              <RotateCcw aria-hidden className="size-4" /> Retry
            </Button>
          }
        >
          {list.message}
        </Alert>
        {hasCaseRows ? <ul aria-label="Private reports">{caseRows}</ul> : null}
      </>
    );
  const caseOf = (submission: SubmissionView) => cases.find((record) => record.id === submission.caseId);
  const ordered = orderedSubmissions(list.submissions, focusId, caseOf, shows);
  const quiet = grantError === null && !list.authorityUnavailable && list.refreshError === null;
  if (quiet && cases.length === 0 && shownSubmissions(list.submissions, focusId).length === 0) return empty;
  return (
    <section id="security-submissions" aria-labelledby="security-submissions-heading" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="security-submissions-heading" className="text-xl font-semibold text-foreground">
          Private reports
        </h2>
        <div className="flex items-center gap-2">
          {controls}
          <Refresh label="Refresh reports" onRefresh={onRefresh} />
        </div>
      </div>
      {list.authorityUnavailable ? (
        <p role="status" className="flex items-center gap-2">
          <Status title="Some maintainer access could not be checked" presentation={{ tone: "Caution", icon: "Alert", label: "Partial list" }} />
          <Refresh label="Retry access check" onRefresh={onRefresh} />
        </p>
      ) : null}
      {list.refreshError === null ? null : (
        <p role="alert" className="flex items-center gap-2">
          <Status title={list.refreshError} presentation={{ tone: "Caution", icon: "Alert", label: "Stale" }} />
          <span className="sr-only">{list.refreshError}</span>
          <Refresh label="Retry" onRefresh={onRefresh} />
        </p>
      )}
      {grantError === null ? null : <Alert variant="destructive">{grantErrors[grantError] ?? grantErrors.grant_exchange_failed}</Alert>}
      <ul aria-labelledby="security-submissions-heading">
        {ordered.map((submission) => (
          <Fragment key={submission.id}>{entry(submission, caseOf(submission), submission.id === focusId)}</Fragment>
        ))}
        {caseRows}
      </ul>
    </section>
  );
}
