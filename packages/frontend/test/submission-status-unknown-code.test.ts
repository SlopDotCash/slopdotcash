// spec/frontend/drafts.md, "Submitted report text is kept only while its submission can still be sent and is erased on sign-out"
import type { SubmissionView } from "@repo/security/client";
import { describe, expect, it } from "vitest";
import { githubSubmissionStatus, submissionStatus } from "../src/screens/security/program/summary.ts";

const submission = (overrides: Record<string, unknown>): SubmissionView =>
  ({ state: "failed", failureCode: null, intake: null, ...overrides }) as unknown as SubmissionView;

describe("a submission status for a code the labels do not name", () => {
  it("reads as the fallback, not as an Object.prototype member", () => {
    for (const failureCode of ["unknown", "toString", "constructor", "__proto__"])
      expect(githubSubmissionStatus(submission({ failureCode }), 0)).toBe("GitHub did not accept the report.");
    expect(githubSubmissionStatus(submission({ failureCode: "forbidden" }), 0)).toBe("GitHub refused the report for your account.");
  });

  it("reads an unnamed screening state as unscreened", () => {
    const intake = { canForward: false, routingState: "pending", reviewedAt: null, state: "toString" };
    expect(submissionStatus(submission({ intake }), 0)).toBe("Unscreened");
    expect(submissionStatus(submission({ intake: { ...intake, state: "queued" } }), 0)).toBe("Queued");
  });
});
