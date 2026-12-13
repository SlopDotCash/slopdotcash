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

it('reads a security case where security case settlement privacy notice is a published notice (spec/settlement/privateAward.md, "Exact amounts are shown before authorization")', () => {
  expect(caseOf(caseRecordOf())).toBeDefined();
  expect(caseOf(caseRecordOf({ settlement: { state: "paid", network: "ethereum", privacyNotice: "Chain transactions reveal the vault, GitHub actor number, destination, time and amounts. Never include report data in a transaction." } }))).toBeDefined();
});

it('refuses a security case where security case settlement privacy notice is a published notice does not hold (spec/settlement/privateAward.md, "Exact amounts are shown before authorization")', () => {
  expect(caseOf(caseRecordOf({ settlement: { state: "paid", network: "ethereum", privacyNotice: "Payments are private." } }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ settlement: { state: "paid", network: "ethereum", privacyNotice: "" } }))).toBeUndefined();
});
