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

it('reads a security case where a financial security case view carries no intake (spec/security/privacy.md, "Read authorization comes from the current case roles and is audited before delivery")', () => {
  expect(caseOf(caseRecordOf({ view: "financial", viewerRoles: ["financial"], intake: undefined }))).toBeDefined();
  expect(caseOf(caseRecordOf({ view: "reporter", viewerRoles: ["reporter"], intake: null }))).toBeDefined();
  expect(caseOf(caseRecordOf({ intake: null }))).toBeDefined();
});

it('refuses a security case where a financial security case view carries no intake does not hold (spec/security/privacy.md, "Read authorization comes from the current case roles and is audited before delivery")', () => {
  expect(caseOf(caseRecordOf({ view: "financial", viewerRoles: ["financial"], intake: null }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ view: "financial", viewerRoles: ["financial"], intake: {} }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ intake: undefined }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ view: "reporter", viewerRoles: ["reporter"], intake: undefined }))).toBeUndefined();
});
