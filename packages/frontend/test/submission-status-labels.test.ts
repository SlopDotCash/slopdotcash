// spec/security/forwarding.md, "Each request uses its own exact row revision and a reporter-only v1 grant"
import { describe, expect, it } from "vitest";
import { githubSubmissionStatus, submissionStatus } from "../src/screens/security/program/summary.ts";

type Submission = Parameters<typeof githubSubmissionStatus>[0];

describe("submission status labels", () => {
  it("names a known failure and screening state", () => {
    expect(githubSubmissionStatus({ state: "failed", failureCode: "forbidden" } as Submission, 0)).toBe("GitHub refused the report for your account.");
    expect(submissionStatus({ intake: { canForward: false, reviewedAt: null, state: "queued" } } as Submission, 0)).toBe("Queued");
  });

  it("does not resolve an unknown state through Object.prototype", () => {
    expect(githubSubmissionStatus({ state: "failed", failureCode: "toString" } as Submission, 0)).toBe("GitHub did not accept the report.");
    expect(githubSubmissionStatus({ state: "failed", failureCode: "constructor" } as Submission, 0)).toBe("GitHub did not accept the report.");
    expect(submissionStatus({ intake: { canForward: false, reviewedAt: null, state: "toString" } } as Submission, 0)).toBe("Unscreened");
  });
});
