import { expect, it } from "vitest";
import { caseOf } from "../../src/screens/security/cases/case.schema.ts";

const depositOf = (fields: Record<string, unknown> = {}) => ({ state: "needed", amount: "1000000", payPath: "/fee/report/sc_probe0001", ...fields });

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

it('reads a security case where a reporter security case view deposit carries its amount (spec/security/privacy.md, "Read authorization comes from the current case roles and is audited before delivery")', () => {
  expect(caseOf(caseRecordOf({ view: "reporter", viewerRoles: ["reporter"], deposit: depositOf() }))).toBeDefined();
  expect(caseOf(caseRecordOf({ view: "reporter", viewerRoles: ["reporter"], deposit: null }))).toBeDefined();
  expect(caseOf(caseRecordOf({ deposit: undefined }))).toBeDefined();
});

it('refuses a security case where a reporter security case view deposit carries its amount does not hold (spec/security/privacy.md, "Read authorization comes from the current case roles and is audited before delivery")', () => {
  expect(caseOf(caseRecordOf({ view: "reporter", viewerRoles: ["reporter"], deposit: depositOf({ amount: undefined }) }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ view: "reporter", viewerRoles: ["reporter"], deposit: depositOf({ amount: "" }) }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ view: "reporter", viewerRoles: ["reporter"], deposit: depositOf({ amount: "0" }) }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ view: "reporter", viewerRoles: ["reporter"], deposit: depositOf({ amount: "01000000" }) }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ view: "reporter", viewerRoles: ["reporter"], deposit: depositOf({ amount: " 1000000 " }) }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ view: "reporter", viewerRoles: ["reporter"], deposit: depositOf({ amount: "1000000\u200B" }) }))).toBeUndefined();
});
