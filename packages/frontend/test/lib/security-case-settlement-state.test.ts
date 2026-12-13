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

it('reads a security case where security case settlement state is a published state (spec/security/cases.md, "An award commits only under paid terms, eligibility and project clearance")', () => {
  expect(caseOf(caseRecordOf())).toBeDefined();
  expect(caseOf(caseRecordOf({ settlement: { state: "paid", network: "ethereum" } }))).toBeDefined();
  expect(caseOf(caseRecordOf({ settlement: { state: "held", network: "ethereum" } }))).toBeDefined();
  expect(caseOf(caseRecordOf({ settlement: { state: "awaiting-external-payment", network: "ethereum" } }))).toBeDefined();
  expect(caseOf(caseRecordOf({ settlement: { state: "needs-wallet", network: "ethereum" } }))).toBeDefined();
  expect(caseOf(caseRecordOf({ settlement: { state: "awaiting-owner-commitment", network: "ethereum" } }))).toBeDefined();
  expect(caseOf(caseRecordOf({ settlement: { state: "uncertain", network: "ethereum" } }))).toBeDefined();
  expect(caseOf(caseRecordOf({ settlement: { state: "ready", network: "ethereum" } }))).toBeDefined();
  expect(caseOf(caseRecordOf({ settlement: { state: "processing", network: "ethereum" } }))).toBeDefined();
  expect(caseOf(caseRecordOf({ settlement: { state: "submitted", network: "ethereum" } }))).toBeDefined();
});

it('refuses a security case where security case settlement state is a published state does not hold (spec/security/cases.md, "An award commits only under paid terms, eligibility and project clearance")', () => {
  expect(caseOf(caseRecordOf({ settlement: { state: "pending", network: "ethereum" } }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ settlement: { state: "Paid", network: "ethereum" } }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ settlement: { state: "", network: "ethereum" } }))).toBeUndefined();
});
