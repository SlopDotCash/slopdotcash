import { expect, it } from "vitest";
import { caseOf } from "../../src/screens/security/cases/case.schema.ts";

const caseRecordOf = (nextStepDueAt: string | null) => ({
  id: "sc_probe0001",
  projectId: "slopdotcash",
  revision: 1,
  view: "restricted",
  viewerRoles: ["security-maintainer"],
  allowedActions: [],
  nextStep: "Review the report and the AI summary, then decide or ask the reporter for information.",
  nextStepDueAt,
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
});

it('reads a security case whose next step due time is an exact UTC time (spec/security/cases.md, "An award commits only under paid terms, eligibility and project clearance")', () => {
  expect(caseOf(caseRecordOf("2026-11-18T09:00:00.000Z"))).toBeDefined();
  expect(caseOf(caseRecordOf(null))).toBeDefined();
});

it('refuses a security case whose next step due time is not an exact UTC time (spec/security/cases.md, "An award commits only under paid terms, eligibility and project clearance")', () => {
  expect(caseOf(caseRecordOf("2026-11-18T09:00:00Z"))).toBeUndefined();
  expect(caseOf(caseRecordOf("2026-11-18T09:00:00.000+01:00"))).toBeUndefined();
  expect(caseOf(caseRecordOf("2026-02-30T00:00:00.000Z"))).toBeUndefined();
  expect(caseOf(caseRecordOf("tomorrow"))).toBeUndefined();
  expect(caseOf(caseRecordOf(""))).toBeUndefined();
});
