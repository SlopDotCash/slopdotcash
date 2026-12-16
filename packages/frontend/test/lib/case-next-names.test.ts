import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { SecurityCase } from "../../src/screens/security/cases/case.schema.ts";

const decode = Schema.decodeUnknownResult(SecurityCase);
const securityCase = (nextStep: string, submissionState: string) => ({
  id: "case-1", projectId: "slop", revision: 1, view: "reporter", viewerRoles: [], allowedActions: [],
  nextStep, nextStepDueAt: null, submissionState, receivedAt: null,
  receivedAtSource: null, policyRevision: null, terms: null, awardState: "none", award: null,
  relatedParty: "none", relatedPartyReview: "none", paymentState: "none", paymentRail: "none",
  settlement: null, paymentNetworks: [], paymentDeadline: null,
});
const bad = ["", " ", " named", "named "];

it("reads a security case naming its next step and submission state", () => {
  expect(Result.isSuccess(decode(securityCase("triage", "submitted")))).toBe(true);
});
it("refuses a security case naming no next step or submission state, or a padded one", () => {
  for (const value of bad) {
    expect(Result.isSuccess(decode(securityCase(value, "submitted")))).toBe(false);
    expect(Result.isSuccess(decode(securityCase("triage", value)))).toBe(false);
  }
});
