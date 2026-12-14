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


it('reads a security case where a security case maintainer recover-payment action accompanies a revoke-triager action (spec/settlement/privateAward.md, "Direct payment actions require a current financial approver")', () => {
  expect(caseOf(caseRecordOf({ view: "restricted", viewerRoles: ["security-maintainer"], allowedActions: ["assign-triager", "revoke-triager", "verify-payment", "recover-payment"] }))).toBeDefined();
  expect(caseOf(caseRecordOf({ view: "financial", viewerRoles: ["financial"], allowedActions: ["verify-payment", "recover-payment"] }))).toBeDefined();
  expect(caseOf(caseRecordOf({ allowedActions: [] }))).toBeDefined();
});

it('refuses a security case where a security case maintainer recover-payment action accompanies a revoke-triager action does not hold (spec/settlement/privateAward.md, "Direct payment actions require a current financial approver")', () => {
  expect(caseOf(caseRecordOf({ view: "restricted", viewerRoles: ["security-maintainer"], allowedActions: ["assign-triager", "verify-payment", "recover-payment"] }))).toBeUndefined();
});
