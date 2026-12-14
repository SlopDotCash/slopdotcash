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

it('reads a security case where a restricted security case view reservation names its root cause key (spec/security/privacy.md, "Read authorization comes from the current case roles and is audited before delivery")', () => {
  expect(caseOf(caseRecordOf({ reservation: reservationOf() }))).toBeDefined();
  expect(caseOf(caseRecordOf({ reservation: reservationOf({ rootCauseKey: "a-b" }) }))).toBeDefined();
  expect(caseOf(caseRecordOf({ reservation: reservationOf({ rootCauseKey: "a".repeat(80) }) }))).toBeDefined();
  expect(caseOf(caseRecordOf({ reservation: null }))).toBeDefined();
  expect(caseOf(caseRecordOf({ view: "financial", viewerRoles: ["financial"], payee: { githubLogin: "octocat" }, reservation: reservationOf({ rootCauseKey: undefined }) }))).toBeDefined();
  expect(caseOf(caseRecordOf({ view: "reporter", viewerRoles: ["reporter"], reservation: undefined }))).toBeDefined();
});

it('refuses a security case where a restricted security case view reservation names its root cause key does not hold (spec/security/privacy.md, "Read authorization comes from the current case roles and is audited before delivery")', () => {
  expect(caseOf(caseRecordOf({ reservation: reservationOf({ rootCauseKey: undefined }) }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ reservation: reservationOf({ rootCauseKey: null }) }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ reservation: reservationOf({ rootCauseKey: "" }) }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ reservation: reservationOf({ rootCauseKey: "   " }) }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ reservation: reservationOf({ rootCauseKey: " withdrawal-rounding " }) }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ reservation: reservationOf({ rootCauseKey: "withdrawal-rounding\u200B" }) }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ reservation: reservationOf({ rootCauseKey: "Not-A-Key!" }) }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ reservation: reservationOf({ rootCauseKey: "x" }) }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ reservation: reservationOf({ rootCauseKey: "bad_key" }) }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ reservation: reservationOf({ rootCauseKey: "-abc" }) }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ reservation: reservationOf({ rootCauseKey: "abc-" }) }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ reservation: reservationOf({ rootCauseKey: "Missing-Check" }) }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ reservation: reservationOf({ rootCauseKey: "ab\u0001cd" }) }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ reservation: reservationOf({ rootCauseKey: "a".repeat(81) }) }))).toBeUndefined();
});
