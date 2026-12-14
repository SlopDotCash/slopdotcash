import { expect, it } from "vitest";
import { caseOf } from "../../src/screens/security/cases/case.schema.ts";

const reservationOf = (fields: Record<string, unknown> = {}) => ({ rootCauseKey: "withdrawal-rounding", grossMinor: "10000", currency: "USDC", policyRevision: 1, reservedAt: "2026-12-01T00:00:00.000Z", ...fields });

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

it('reads a security case where a reporter security case view carries no reservation (spec/security/privacy.md, "Read authorization comes from the current case roles and is audited before delivery")', () => {
  expect(caseOf(caseRecordOf({ view: "reporter", viewerRoles: ["reporter"], reservation: undefined }))).toBeDefined();
  expect(caseOf(caseRecordOf({ rootCauseKey: "withdrawal-rounding", reservation: reservationOf() }))).toBeDefined();
  expect(caseOf(caseRecordOf({ view: "financial", viewerRoles: ["financial"], payee: { githubLogin: "octocat" }, reservation: reservationOf({ rootCauseKey: undefined }) }))).toBeDefined();
  expect(caseOf(caseRecordOf({ reservation: null }))).toBeDefined();
});

it('refuses a security case where a reporter security case view carries no reservation does not hold (spec/security/privacy.md, "Read authorization comes from the current case roles and is audited before delivery")', () => {
  expect(caseOf(caseRecordOf({ view: "reporter", viewerRoles: ["reporter"], reservation: reservationOf() }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ view: "reporter", viewerRoles: ["reporter"], reservation: null }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ reservation: undefined }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ view: "financial", viewerRoles: ["financial"], payee: { githubLogin: "octocat" }, reservation: undefined }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ view: "financial", viewerRoles: ["financial"], payee: { githubLogin: "octocat" }, reservation: {} }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ view: "financial", viewerRoles: ["financial"], payee: { githubLogin: "octocat" }, reservation: reservationOf({ rootCauseKey: undefined, currency: undefined }) }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ rootCauseKey: "withdrawal-rounding", reservation: reservationOf({ grossMinor: "-5" }) }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ rootCauseKey: "withdrawal-rounding", reservation: reservationOf({ policyRevision: 1.5 }) }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ rootCauseKey: "withdrawal-rounding", reservation: reservationOf({ reservedAt: "not-a-time" }) }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ rootCauseKey: "other-key", reservation: reservationOf() }))).toBeUndefined();
});
