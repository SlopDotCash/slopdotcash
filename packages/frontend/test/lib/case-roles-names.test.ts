import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { SecurityCase } from "../../src/screens/security/cases/case.schema.ts";

const decode = Schema.decodeUnknownResult(SecurityCase);
const securityCase = (viewerRoles: Array<string>, allowedActions: Array<string>) => ({
  id: "case-1", projectId: "slop", revision: 1, view: "reporter", viewerRoles, allowedActions,
  nextStep: "triage", nextStepDueAt: null, submissionState: "submitted", receivedAt: null,
  receivedAtSource: null, policyRevision: null, terms: null, awardState: "none", award: null,
  relatedParty: "none", relatedPartyReview: "none", paymentState: "none", paymentRail: "none",
  settlement: null, paymentNetworks: [], paymentDeadline: null,
});
const bad = ["", " ", " named", "named "];

it("reads a security case naming its viewer roles and allowed actions", () => {
  expect(Result.isSuccess(decode(securityCase(["reporter"], ["comment"])))).toBe(true);
  expect(Result.isSuccess(decode(securityCase([], [])))).toBe(true);
});
it("refuses a security case with an unnamed or padded viewer role or allowed action", () => {
  for (const value of bad) {
    expect(Result.isSuccess(decode(securityCase([value], [])))).toBe(false);
    expect(Result.isSuccess(decode(securityCase([], [value])))).toBe(false);
  }
});
