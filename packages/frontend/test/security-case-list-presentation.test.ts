// spec/security/cases.md, "A case is received once, from a Slop receipt, a verified GitHub receipt or a confirmed legacy claim"
import { describe, expect, it } from "vitest";
import { caseOf, type SecurityCase } from "../src/screens/security/cases/case.schema.ts";
import { listPresentation } from "../src/screens/security/cases/labels.ts";
import { githubSubmissionStatus, submissionStatus } from "../src/screens/security/program/summary.ts";

function record(submissionState: string, receiptState?: string): SecurityCase {
  const decoded = caseOf({
    id: "sc_probe0001",
    projectId: "slopdotcash",
    revision: 1,
    view: "reporter",
    viewerRoles: ["reporter"],
    allowedActions: [],
    nextStep: "Slop is confirming this report with GitHub.",
    nextStepDueAt: null,
    submissionState,
    receivedAt: null,
    receivedAtSource: null,
    policyRevision: null,
    terms: null,
    awardState: "not-applicable",
    award: null,
    relatedParty: "not-applicable",
    relatedPartyReview: "not-applicable",
    paymentState: "not-applicable",
    paymentRail: "direct",
    settlement: null,
    paymentNetworks: [],
    paymentDeadline: null,
    ...(receiptState === undefined ? {} : { receiptState }),
  });
  if (decoded === undefined) throw new Error("fixture did not decode");
  return decoded;
}

const cases: ReadonlyArray<readonly [string, string | undefined, string, string]> = [
  ["claimed", "received", "Checking", "Caution"],
  ["link-rejected", "received", "Unconfirmed", "Negative"],
  ["verified", "triaging", "In review", "Neutral"],
  ["verified", "needs-information", "Info needed", "Caution"],
  ["verified", "rejected", "Rejected", "Negative"],
  ["verified", undefined, "Received", "Neutral"],
  ["claimed", undefined, "Checking", "Caution"],
  ["link-rejected", undefined, "Unconfirmed", "Negative"],
];

describe("security case list badge", () => {
  for (const [submissionState, receiptState, label, tone] of cases) {
    it(`${submissionState}+${receiptState ?? "-"} shows ${label}/${tone} like the detail view`, () => {
      const shown = listPresentation(record(submissionState, receiptState));
      expect(shown).toEqual({ label, tone, icon: "Dot" });
    });
  }
});

describe("security submission status labels (run279)", () => {
  it('a failure or screening word naming an Object member reads as the fallback label (spec/frontend/drafts.md, "Submitted report text is kept only while its submission can still be sent and is erased on sign-out")', () => {
    expect(githubSubmissionStatus({ state: "failed", failureCode: "toString" } as never, 0)).toBe("GitHub did not accept the report.");
    expect(githubSubmissionStatus({ state: "failed", failureCode: "constructor" } as never, 0)).toBe("GitHub did not accept the report.");
    expect(githubSubmissionStatus({ state: "failed", failureCode: "forbidden" } as never, 0)).toBe("GitHub refused the report for your account.");
    expect(submissionStatus({ intake: { state: "toString", canForward: false, routingState: "pending", reviewedAt: null } } as never, 0)).toBe("Unscreened");
    expect(submissionStatus({ intake: { state: "queued", canForward: false, routingState: "pending", reviewedAt: null } } as never, 0)).toBe("Queued");
  });
});
