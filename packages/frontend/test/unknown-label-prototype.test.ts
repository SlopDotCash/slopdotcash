// spec/security/enforcement.md, "Each repository clears on its own admission, exemption or retained clean scan"; spec/frontend/drafts.md, "Submitted report text is kept only while its submission can still be sent and is erased on sign-out"; spec/slopbot/categories.md, "The verdict schema has ten categories and the PRD table names their actions"
import type { SubmissionView } from "@repo/security/client";
import { describe, expect, it } from "vitest";
import { clearanceStateLabel } from "../src/screens/admin/vetting.ts";
import { penaltyLabel } from "../src/screens/profiles/profile.ts";
import { githubSubmissionStatus, submissionStatus } from "../src/screens/security/program/summary.ts";

const submission = (overrides: Partial<SubmissionView>): SubmissionView => ({
  id: "ss_8d1f3b2c4a5e6f70",
  projectId: "acme-vault",
  repository: "acme/vault",
  origin: "slop",
  state: "failed",
  revision: 3,
  attempt: 0,
  advisory: null,
  githubCreatedAt: null,
  failureCode: null,
  caseId: null,
  retryAllowed: false,
  reconcileAfter: null,
  createdAt: "2026-11-16T14:20:00.000Z",
  updatedAt: "2026-11-16T14:25:00.000Z",
  intake: null,
  ...overrides,
});

describe("unknown labels", () => {
  it("labels known values and falls back for unknown ones", () => {
    expect(clearanceStateLabel("cleared")).toBe("Cleared");
    expect(clearanceStateLabel("some-new-state")).toBe("some-new-state");
    expect(penaltyLabel("spam")).toBe("Spam");
    expect(penaltyLabel("some-new-category")).toBe("some-new-category");
    expect(githubSubmissionStatus(submission({ failureCode: "forbidden" }), 0)).toBe("GitHub refused the report for your account.");
  });

  it("does not resolve an unknown label through Object.prototype", () => {
    for (const key of ["constructor", "toString", "hasOwnProperty", "__proto__"]) {
      expect(clearanceStateLabel(key)).toBe(key);
      expect(penaltyLabel(key)).toBe(key);
      expect(githubSubmissionStatus(submission({ failureCode: key }), 0)).toBe("GitHub did not accept the report.");
      expect(
        submissionStatus(
          submission({
            state: "submitted",
            intake: {
              state: key,
              receivedAt: "2026-11-16T14:20:00.000Z",
              revision: 2,
              reportVersion: 1,
              routingState: "routed",
              reason: null,
              reviewedAt: null,
              canReview: false,
              canForward: false,
              canRetryScreening: false,
              canAuthorize: false,
              canRevise: false,
            },
          }),
          0,
        ),
      ).toBe("Unscreened");
    }
  });
});
