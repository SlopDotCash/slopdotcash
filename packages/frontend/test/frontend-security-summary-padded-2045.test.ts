// spec/security/forwarding.md, "Each request uses its own exact row revision and a reporter-only v1 grant"
import { describe, expect, it } from "vitest";
import { caseTitle, githubSubmissionStatus, needsLinkFallback, reportNeedsAction, sendable, shownSubmissions, submissionStatus } from "../src/screens/security/program/summary.ts";

const submission = (overrides: Record<string, unknown>) => ({
  id: " sub-1 ",
  state: " Draft ",
  failureCode: null,
  advisory: null,
  retryAllowed: false,
  origin: " Direct ",
  reconcileAfter: null,
  githubCreatedAt: null,
  caseId: null,
  intake: null,
  ...overrides,
});

describe("security submission recording spelling", () => {
  it("shows a padded submission the same as an ordinary one", () => {
    expect(githubSubmissionStatus(submission({}) as never, 0)).toBe("Ready to verify");
    expect(sendable(submission({}) as never)).toBe(true);
    expect(githubSubmissionStatus(submission({ state: " Failed ", failureCode: " PVR-Disabled " }) as never, 0)).toBe("GitHub private reporting is off. Not sent.");
    expect(submissionStatus(submission({ intake: { canForward: false, routingState: " Pending ", reviewedAt: null, state: " Queued " } }) as never, 0)).toBe("Queued");
    expect(reportNeedsAction(submission({ intake: { canRetryScreening: false, canReview: true, canRevise: false, state: " Needs-Information " } }) as never)).toBe(true);
    expect(caseTitle({ id: " case-12345678 ", advisory: { ghsa: " GHSA-abcd " } })).toBe("GHSA-abcd");
    expect(needsLinkFallback([submission({ state: " Failed ", failureCode: " Unverifiable " })] as never)).toBe(true);
    expect(shownSubmissions([submission({ state: " Abandoned " })] as never, " sub-1 ")).toHaveLength(1);
  });

  it("still shows an unknown state as not accepted", () => {
    expect(githubSubmissionStatus(submission({ state: " Bogus " }) as never, 0)).toBe("GitHub did not accept the report.");
    expect(shownSubmissions([submission({ state: " Abandoned " })] as never, null)).toHaveLength(0);
  });
});
