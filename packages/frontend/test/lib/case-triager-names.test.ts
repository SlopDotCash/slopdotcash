import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { SecurityCase } from "../../src/screens/security/cases/case.schema.ts";

const decode = Schema.decodeUnknownResult(SecurityCase);
const securityCase = (githubId: string, githubLogin: string) => ({
  id: "case-1", projectId: "slop", revision: 1, view: "reporter", viewerRoles: [], allowedActions: [],
  nextStep: "triage", nextStepDueAt: null, submissionState: "submitted", receivedAt: null,
  receivedAtSource: null, policyRevision: null, terms: null, awardState: "none", award: null,
  relatedParty: "none", relatedPartyReview: "none", paymentState: "none", paymentRail: "none",
  settlement: null, paymentNetworks: [], paymentDeadline: null,
  triagers: [{ githubId, githubLogin, revokedAt: null }],
});
const bad = ["", " ", " named", "named "];

it("reads a security case whose triager names its GitHub identity", () => {
  expect(Result.isSuccess(decode(securityCase("123456", "kathrinaa-irene")))).toBe(true);
});
it("refuses a security case triager naming no GitHub id or login, or a padded one", () => {
  for (const value of bad) {
    expect(Result.isSuccess(decode(securityCase(value, "kathrinaa-irene")))).toBe(false);
    expect(Result.isSuccess(decode(securityCase("123456", value)))).toBe(false);
  }
});
