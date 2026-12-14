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

it('reads a security case where a security case reservation names its currency (spec/security/privacy.md, "Read authorization comes from the current case roles and is audited before delivery")', () => {
  expect(caseOf(caseRecordOf({ reservation: reservationOf() }))).toBeDefined();
  expect(caseOf(caseRecordOf({ reservation: null }))).toBeDefined();
  expect(caseOf(caseRecordOf({ view: "reporter", viewerRoles: ["reporter"], reservation: undefined }))).toBeDefined();
});

it('refuses a security case where a security case reservation names its currency does not hold (spec/security/privacy.md, "Read authorization comes from the current case roles and is audited before delivery")', () => {
  expect(caseOf(caseRecordOf({ reservation: reservationOf({ currency: undefined }) }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ reservation: reservationOf({ currency: "" }) }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ reservation: reservationOf({ currency: "usdc" }) }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ reservation: reservationOf({ currency: " USDC " }) }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ reservation: reservationOf({ currency: "USDC\u200B" }) }))).toBeUndefined();
});
