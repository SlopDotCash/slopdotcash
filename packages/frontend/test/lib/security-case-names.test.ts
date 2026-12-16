import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { SecurityCase } from "../../src/screens/security/cases/case.schema.ts";

const decode = Schema.decodeUnknownResult(SecurityCase);
const securityCase = (id: string, projectId: string) => ({
  id, projectId, revision: 1, view: "reporter", viewerRoles: [], allowedActions: [],
  nextStep: "triage", nextStepDueAt: null, submissionState: "submitted", receivedAt: null,
  receivedAtSource: null, policyRevision: null, terms: null, awardState: "none", award: null,
  relatedParty: "none", relatedPartyReview: "none", paymentState: "none", paymentRail: "none",
  settlement: null, paymentNetworks: [], paymentDeadline: null,
});
const bad = ["", " ", " named", "named "];

it("reads a security case naming its case and project", () => {
  expect(Result.isSuccess(decode(securityCase("case-1", "slop")))).toBe(true);
});
it("refuses a security case naming no case or project, or a padded one", () => {
  for (const value of bad) {
    expect(Result.isSuccess(decode(securityCase(value, "slop")))).toBe(false);
    expect(Result.isSuccess(decode(securityCase("case-1", value)))).toBe(false);
  }
});
