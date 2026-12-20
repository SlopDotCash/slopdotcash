import { describe, expect, it } from "vitest";
import { githubSubmissionStatus, submissionStatus } from "../src/screens/security/program/summary.ts";

describe("submission status labels", () => {
  it("keeps the named failure and screening labels", () => {
    expect(githubSubmissionStatus({ state: "failed", failureCode: "forbidden" } as never, 0)).toBe("GitHub refused the report for your account.");
    expect(submissionStatus({ intake: { canForward: false, routingState: "pending", reviewedAt: null, state: "queued" } } as never, 0)).toBe("Queued");
  });

  it("reads the fallback for a prototype-named failure code or screening state", () => {
    expect(githubSubmissionStatus({ state: "failed", failureCode: "toString" } as never, 0)).toBe("GitHub did not accept the report.");
    expect(githubSubmissionStatus({ state: "failed", failureCode: "constructor" } as never, 0)).toBe("GitHub did not accept the report.");
    expect(submissionStatus({ intake: { canForward: false, routingState: "pending", reviewedAt: null, state: "toString" } } as never, 0)).toBe("Unscreened");
  });
});
