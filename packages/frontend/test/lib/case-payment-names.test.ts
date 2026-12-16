import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { SecurityCase } from "../../src/screens/security/cases/case.schema.ts";

const decode = Schema.decodeUnknownResult(SecurityCase);
const securityCase = (paymentRail: string, paymentNetworks: Array<string>) => ({
  id: "case-1", projectId: "slop", revision: 1, view: "reporter", viewerRoles: [], allowedActions: [],
  nextStep: "triage", nextStepDueAt: null, submissionState: "submitted", receivedAt: null,
  receivedAtSource: null, policyRevision: null, terms: null, awardState: "none", award: null,
  relatedParty: "none", relatedPartyReview: "none", paymentState: "none", paymentRail,
  settlement: null, paymentNetworks, paymentDeadline: null,
});
const bad = ["", " ", " named", "named "];

it("reads a security case naming its payment rail and payment networks", () => {
  expect(Result.isSuccess(decode(securityCase("direct", ["base"])))).toBe(true);
  expect(Result.isSuccess(decode(securityCase("none", [])))).toBe(true);
});
it("refuses a security case with an unnamed or padded payment rail or payment network", () => {
  for (const value of bad) {
    expect(Result.isSuccess(decode(securityCase(value, [])))).toBe(false);
    expect(Result.isSuccess(decode(securityCase("direct", [value])))).toBe(false);
  }
});
