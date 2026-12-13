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

it('reads a security case whose allowed actions are published actions (spec/security/cases.md, "Current technical approvers and triagers request information on the current report version")', () => {
  for (const action of ["check-receipt", "verify-link", "reject-link", "appeal", "request-information", "decide", "award", "assign-triager", "revoke-triager", "decide-appeal", "decide-related-party", "analyze", "triage-appeal", "consent-payment", "prepare-payment", "verify-payment", "recover-payment", "remediation", "disclosure", "recognition"]) {
    expect(caseOf(caseRecordOf({ allowedActions: [action] }))).toBeDefined();
  }
});

it('refuses a security case whose allowed action is no published action (spec/security/cases.md, "Current technical approvers and triagers request information on the current report version")', () => {
  expect(caseOf(caseRecordOf({ allowedActions: ["delete-case"] }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ allowedActions: ["Decide"] }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ allowedActions: [""] }))).toBeUndefined();
});
