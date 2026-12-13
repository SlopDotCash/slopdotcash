import { expect, it } from "vitest";
import { caseOf } from "../../src/screens/security/cases/case.schema.ts";

const caseRecordOf = (fields: Record<string, unknown> = {}) => ({
  id: "sc_probe0001",
  projectId: "slopdotcash",
  revision: 1,
  view: "restricted",
  viewerRoles: ["security-maintainer"],
  allowedActions: [],
  nextStep: "No action needed.",
  nextStepDueAt: null,
  submissionState: "verified",
  receivedAt: "2026-12-01T00:00:00.000Z",
  receivedAtSource: "github-verified",
  policyRevision: 1,
  terms: { currency: "USDC", decimals: 6, grossMinor: "10000", split: { researcherBasisPoints: 7500, slopBasisPoints: 2500 } },
  awardState: "approved",
  award: { grossMinor: "10000", researcherMinor: "7500", slopMinor: "2500" },
  relatedParty: "not-assessed",
  relatedPartyReview: "not-applicable",
  paymentState: "not-applicable",
  paymentRail: "direct",
  settlement: null,
  paymentNetworks: [],
  paymentDeadline: null,
  ...fields,
});

it('reads a security case naming each allowed action once (spec/security/cases.md, "Current technical approvers and triagers request information on the current report version")', () => {
  expect(caseOf(caseRecordOf({ allowedActions: [] }))).toBeDefined();
  expect(caseOf(caseRecordOf({ allowedActions: ["decide"] }))).toBeDefined();
  expect(caseOf(caseRecordOf({ allowedActions: ["request-information", "decide", "award", "assign-triager", "revoke-triager", "consent-payment", "analyze"] }))).toBeDefined();
});

it('refuses a security case naming an allowed action twice (spec/security/cases.md, "Current technical approvers and triagers request information on the current report version")', () => {
  expect(caseOf(caseRecordOf({ allowedActions: ["decide", "decide"] }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ allowedActions: ["award", "decide", "award"] }))).toBeUndefined();
});
