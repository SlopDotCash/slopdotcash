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
  receiptState: "triaging",
  ...fields,
});

it('reads a security case where a non-financial security case view carries its receipt state (spec/security/privacy.md, "Read authorization comes from the current case roles and is audited before delivery")', () => {
  expect(caseOf(caseRecordOf())).toBeDefined();
  expect(caseOf(caseRecordOf({ receiptState: "needs-information" }))).toBeDefined();
  expect(caseOf(caseRecordOf({ view: "reporter", viewerRoles: ["reporter"] }))).toBeDefined();
  expect(caseOf(caseRecordOf({ view: "financial", viewerRoles: ["financial"], payee: { githubLogin: "octocat" }, receiptState: undefined }))).toBeDefined();
});

it('refuses a security case where a non-financial security case view carries its receipt state does not hold (spec/security/privacy.md, "Read authorization comes from the current case roles and is audited before delivery")', () => {
  expect(caseOf(caseRecordOf({ receiptState: undefined }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ receiptState: "" }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ receiptState: "   " }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ receiptState: " triaging " }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ receiptState: "Triaging" }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ receiptState: "triaging\u200B" }))).toBeUndefined();
});
