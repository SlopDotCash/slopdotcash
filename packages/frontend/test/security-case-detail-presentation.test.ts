// spec/security/cases.md, "A case is received once, from a Slop receipt, a verified GitHub receipt or a confirmed legacy claim"
import { describe, expect, it } from "vitest";
import { caseOf, type SecurityCase } from "../src/screens/security/cases/case.schema.ts";
import { ownerResponsePresentation } from "../src/screens/security/cases/labels.ts";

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
    remediationState: "not-started",
  });
  if (decoded === undefined) throw new Error("fixture did not decode");
  return decoded;
}

const cases: ReadonlyArray<readonly [string, string | undefined, string, string]> = [
  ["claimed", "received", "Checking", "Caution"],
  ["link-rejected", "received", "Unconfirmed", "Negative"],
  ["claimed", "triaging", "Checking", "Caution"],
  ["link-rejected", "triaging", "Unconfirmed", "Negative"],
  ["verified", "received", "Received", "Neutral"],
  ["verified", "triaging", "In review", "Neutral"],
  ["verified", "needs-information", "Info needed", "Caution"],
  ["verified", "rejected", "Rejected", "Negative"],
];

describe("security case detail owner response", () => {
  for (const [submissionState, receiptState, label, tone] of cases) {
    it(`${submissionState}+${receiptState ?? "-"} shows ${label}/${tone} like the list badge`, () => {
      const shown = ownerResponsePresentation(record(submissionState, receiptState));
      expect(shown.label).toBe(label);
      expect(shown.tone).toBe(tone);
    });
  }
});
