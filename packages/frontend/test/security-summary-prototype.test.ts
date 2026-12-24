// spec/security/forwarding.md, "Each request uses its own exact row revision and a reporter-only v1 grant"
import { describe, expect, it } from "vitest";
import { githubSubmissionStatus, submissionStatus } from "../src/screens/security/program/summary.ts";

const failed = (failureCode: string) => ({ state: "failed", failureCode, intake: null }) as never;
const screened = (state: string) =>
  ({ state: "submitted", intake: { canForward: false, routingState: "pending", reviewedAt: null, state } }) as never;

describe("security submission status text", () => {
  it("names a known failure and screening state", () => {
    expect(githubSubmissionStatus(failed("forbidden"), 0)).toBe("GitHub refused the report for your account.");
    expect(submissionStatus(screened("queued"), 0)).toBe("Queued");
  });

  it("does not resolve an unknown code through Object.prototype", () => {
    for (const code of ["toString", "constructor", "hasOwnProperty", "__proto__"]) {
      expect(githubSubmissionStatus(failed(code), 0)).toBe("GitHub did not accept the report.");
      expect(submissionStatus(screened(code), 0)).toBe("Unscreened");
    }
  });
});
