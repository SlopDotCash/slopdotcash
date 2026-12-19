// spec/security/forwarding.md, "Each request uses its own exact row revision and a reporter-only v1 grant"
import { describe, expect, it } from "vitest";
import { githubSubmissionStatus, submissionStatus } from "../src/screens/security/program/summary.ts";

const submission = (overrides: Record<string, unknown>) =>
  ({
    id: "sub-1",
    projectId: "slop",
    repository: "acme/engine",
    origin: "direct",
    state: "failed",
    revision: 1,
    attempt: 1,
    advisory: null,
    githubCreatedAt: null,
    failureCode: null,
    caseId: null,
    retryAllowed: false,
    reconcileAfter: null,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    intake: null,
    ...overrides,
  }) as Parameters<typeof githubSubmissionStatus>[0];

const intake = (state: string) => ({
  state,
  receivedAt: "2026-12-01T00:00:00.000Z",
  revision: 1,
  reportVersion: 1,
  routingState: "pending",
  reason: null,
  reviewedAt: null,
  canReview: false,
  canForward: false,
  canRetryScreening: false,
  canAuthorize: false,
  canRevise: false,
});

describe("security submission status labels", () => {
  it("names known failure and screening codes, and falls back for unknown ones", () => {
    expect(githubSubmissionStatus(submission({ failureCode: "forbidden" }), 0)).toBe("GitHub refused the report for your account.");
    expect(githubSubmissionStatus(submission({ failureCode: "some-new-code" }), 0)).toBe("GitHub did not accept the report.");
    expect(submissionStatus(submission({ intake: intake("queued") }), 0)).toBe("Queued");
    expect(submissionStatus(submission({ intake: intake("some-new-state") }), 0)).toBe("Unscreened");
  });

  it("does not resolve an unknown code through Object.prototype", () => {
    for (const key of ["toString", "constructor", "hasOwnProperty", "__proto__"]) {
      expect(githubSubmissionStatus(submission({ failureCode: key }), 0)).toBe("GitHub did not accept the report.");
      expect(submissionStatus(submission({ intake: intake(key) }), 0)).toBe("Unscreened");
    }
  });
});
