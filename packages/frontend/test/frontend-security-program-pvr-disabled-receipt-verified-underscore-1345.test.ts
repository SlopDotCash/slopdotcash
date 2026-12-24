import { describe, expect, it } from "vitest";
import { githubSubmissionStatus, needsLinkFallback, reportNeedsAction, submissionStatus } from "../src/screens/security/program/summary.ts";

const nowMs = Date.parse("2026-12-24T00:00:00.000Z");
const submission = (fields: Record<string, unknown>) => ({ advisory: null, intake: null, failureCode: null, githubCreatedAt: "2026-12-20T00:00:00.000Z", origin: "direct", retryAllowed: false, reconcileAfter: null, ...fields }) as never;

describe("a security submission recorded with underscores", () => {
  it("still reads its receipt and failure labels", () => {
    expect(githubSubmissionStatus(submission({ state: "receipt_verified" }), nowMs)).toBe(githubSubmissionStatus(submission({ state: "receipt-verified" }), nowMs));
    expect(githubSubmissionStatus(submission({ state: "receipt-verified" }), nowMs)).toContain("GitHub receipt");
    expect(githubSubmissionStatus(submission({ state: "failed", failureCode: "pvr_disabled" }), nowMs)).toBe("GitHub private reporting is off. Not sent.");
    expect(githubSubmissionStatus(submission({ state: "failed", failureCode: "app_not_installed" }), nowMs)).toBe("Slop app not installed. Report on GitHub.");
    expect(needsLinkFallback([submission({ state: "failed", failureCode: "not_private_report" })])).toBe(true);
  });
  it("still reads its screening state and action need", () => {
    const intake = { canForward: false, routingState: "pending", reviewedAt: null, state: "needs_information", canRetryScreening: false, canReview: true, canRevise: false };
    expect(submissionStatus(submission({ state: "submitted", intake }), nowMs)).toBe("Needs evidence");
    expect(reportNeedsAction(submission({ state: "submitted", intake }))).toBe(true);
    expect(reportNeedsAction(submission({ state: "receipt_verified" }))).toBe(false);
  });
});
