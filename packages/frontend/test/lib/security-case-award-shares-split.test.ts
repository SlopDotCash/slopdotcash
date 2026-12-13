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

it('reads a security case where security case award shares follow an approved split (spec/security/cases.md, "An award commits only under paid terms, eligibility and project clearance")', () => {
  expect(caseOf(caseRecordOf())).toBeDefined();
  expect(caseOf(caseRecordOf({ award: { grossMinor: "10000", researcherMinor: "10000", slopMinor: "0" } }))).toBeDefined();
  expect(caseOf(caseRecordOf({ award: { grossMinor: "10000", researcherMinor: "10000", slopMinor: "1500" } }))).toBeDefined();
});

it('refuses a security case where security case award shares follow an approved split does not hold (spec/security/cases.md, "An award commits only under paid terms, eligibility and project clearance")', () => {
  expect(caseOf(caseRecordOf({ award: { grossMinor: "5000", researcherMinor: "4000", slopMinor: "1000" } }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ award: { grossMinor: "10000", researcherMinor: "7500", slopMinor: "0" } }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ award: { grossMinor: "10001", researcherMinor: "7501", slopMinor: "2500" } }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ award: { grossMinor: "9999", researcherMinor: "7499", slopMinor: "2500" } }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ award: { grossMinor: "10000", researcherMinor: "10000", slopMinor: "2500" } }))).toBeUndefined();
});
