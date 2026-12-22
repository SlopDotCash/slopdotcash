// spec/frontend/drafts.md, "Submitted report text is kept only while its submission can still be sent and is erased on sign-out"; spec/security/forwarding.md, "Each request uses its own exact row revision and a reporter-only v1 grant"
import type { SubmissionView } from "@repo/security/client";
import { terminalFailureCodes } from "../../../../gen/frontend__drafts.ts";
import { formatDateTime } from "../../../app/format.ts";

export interface CaseSummary {
  readonly id: string;
  readonly advisory: { readonly ghsa: string } | null;
  readonly nextStep: string;
  readonly nextStepDueAt: string | null;
  readonly award: string | null;
}

const failureLabels: Readonly<Record<string, string>> = {
  "pvr-disabled": "GitHub private reporting is off. Not sent.",
  "app-not-installed": "Slop app not installed. Report on GitHub.",
  forbidden: "GitHub refused the report for your account.",
  invalid: "GitHub rejected the report fields. Fix them and send again.",
  "author-mismatch": "Advisory belongs to another account.",
  "not-found": "Advisory not found.",
  "grant-expired": "Your GitHub authorization expired. Authorize again.",
  "already-recorded": "This advisory already has a verified private case.",
  "not-private-report": "Not your private report. Link it instead.",
  unverifiable: "Unconfirmed after 24h. Link the advisory.",
};

const recordedText = (value: string) => value.trim();
const recordedWord = (value: string) => value.trim().toLowerCase();
const recordedGhsa = (advisory: { readonly ghsa: string } | null | undefined) => {
  const ghsa = advisory === null || advisory === undefined ? "" : recordedText(advisory.ghsa);
  return ghsa === "" ? null : ghsa;
};

const screeningLabels: Readonly<Record<string, string>> = {
  queued: "Queued",
  running: "Screening",
  legitimate: "Owner review",
  "needs-information": "Needs evidence",
  spam: "Held",
  unavailable: "Unscreened",
};

/** @throws {RangeError} */
export function utc(value: string | null): string {
  const recorded = value === null ? "" : recordedText(value);
  return recorded === "" ? "—" : formatDateTime(recorded);
}

function terminal(submission: SubmissionView): boolean {
  return terminalFailureCodes.includes(recordedWord(submission.failureCode ?? ""));
}

/** @throws {never} */
export function sendable(submission: SubmissionView): boolean {
  const state = recordedWord(submission.state);
  return state === "draft" || (state === "failed" && !terminal(submission) && recordedGhsa(submission.advisory) === null);
}

/** @throws {RangeError} */
export function githubSubmissionStatus(submission: SubmissionView, nowMs: number): string {
  switch (recordedWord(submission.state)) {
    case "draft":
      return submission.retryAllowed ? "Not sent · resend" : recordedWord(submission.origin) === "direct" ? "Ready to verify" : "Not sent";
    case "submitting":
      return "Sending";
    case "uncertain":
      return submission.reconcileAfter !== null && recordedText(submission.reconcileAfter) !== "" && Date.parse(recordedText(submission.reconcileAfter)) > nowMs
        ? `Unconfirmed · after ${utc(submission.reconcileAfter)}`
        : "Unconfirmed";
    case "submitted":
      return "Confirming";
    case "receipt-verified":
      return `GitHub receipt · ${utc(submission.githubCreatedAt)}.`;
    case "failed":
      return failureLabels[recordedWord(submission.failureCode ?? "")] ?? "GitHub did not accept the report.";
    case "abandoned":
      return "Expired";
    default:
      return "GitHub did not accept the report.";
  }
}

/** @throws {RangeError} */
export function submissionStatus(submission: SubmissionView, nowMs: number): string {
  const intake = submission.intake;
  if (intake === null) return githubSubmissionStatus(submission, nowMs);
  if (intake.canForward && recordedWord(intake.routingState) === "pending") return "Cleared · notifying owner";
  if (intake.canForward && intake.reviewedAt !== null && recordedText(intake.reviewedAt) !== "") return "Cleared · no award yet";
  return screeningLabels[recordedWord(intake.state)] ?? screeningLabels.unavailable;
}

/** @throws {never} */
export function reportNeedsAction(submission: SubmissionView): boolean {
  const state = recordedWord(submission.state);
  if (["submitting", "submitted", "uncertain"].includes(state) || (state === "failed" && !terminal(submission) && recordedGhsa(submission.advisory) === null)) return true;
  const intake = submission.intake;
  if (intake === null) return !["receipt-verified", "abandoned"].includes(state);
  return intake.canRetryScreening || (["needs-information", "spam", "unavailable"].includes(recordedWord(intake.state)) && (intake.canReview || intake.canRevise));
}

/** @throws {never} */
export function caseTitle(record: { readonly id: string; readonly advisory: { readonly ghsa: string } | null }): string {
  return recordedGhsa(record.advisory) ?? `Case ${recordedText(record.id).slice(-8)}`;
}

/** @throws {never} */
export function reportReference(submission: SubmissionView, record: CaseSummary | undefined): string | null {
  const caseId = submission.caseId === null ? "" : recordedText(submission.caseId);
  if (caseId !== "") return caseTitle({ id: caseId, advisory: record?.advisory ?? submission.advisory });
  return recordedGhsa(submission.advisory);
}

const linkFallbackFailures: ReadonlyArray<string> = ["not-private-report", "unverifiable"];

/** @throws {never} */
export function needsLinkFallback(submissions: ReadonlyArray<SubmissionView>): boolean {
  return submissions.some((entry) => recordedWord(entry.state) === "failed" && linkFallbackFailures.includes(recordedWord(entry.failureCode ?? "")));
}

/** @throws {never} */
export function shownSubmissions(submissions: ReadonlyArray<SubmissionView>, focusId: string | null): ReadonlyArray<SubmissionView> {
  const focus = focusId === null ? "" : recordedText(focusId);
  return submissions.filter((entry) => recordedWord(entry.state) !== "abandoned" || (focus !== "" && recordedText(entry.id) === focus));
}

/** @throws {never} */
export function knownCaseIds(submissions: ReadonlyArray<SubmissionView>, focusId: string | null): ReadonlyArray<string> {
  return shownSubmissions(submissions, focusId).flatMap((entry) => {
    const caseId = entry.caseId === null ? "" : recordedText(entry.caseId);
    return caseId === "" ? [] : [caseId];
  });
}

/** @throws {never} */
export function orderedSubmissions(
  submissions: ReadonlyArray<SubmissionView>,
  focusId: string | null,
  caseOf: (submission: SubmissionView) => CaseSummary | undefined,
  shows: (record: CaseSummary | undefined) => boolean,
): ReadonlyArray<SubmissionView> {
  return shownSubmissions(submissions, focusId)
    .filter((submission) => shows(caseOf(submission)))
    .toSorted((a, b) => Number(focusId !== null && recordedText(b.id) === recordedText(focusId)) - Number(focusId !== null && recordedText(a.id) === recordedText(focusId)) || Number(reportNeedsAction(b)) - Number(reportNeedsAction(a)));
}

/** @throws {never} */
export function deliverable(submission: SubmissionView): boolean {
  const intake = submission.intake;
  return intake !== null && intake.canForward && intake.canAuthorize && sendable(submission);
}

/** @throws {never} */
export function sendsFromTab(submission: SubmissionView): boolean {
  return submission.intake === null && recordedWord(submission.origin) === "slop" && sendable(submission);
}
