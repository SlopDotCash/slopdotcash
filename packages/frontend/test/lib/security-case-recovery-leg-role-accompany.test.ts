import { expect, it } from "vitest";
import { caseOf } from "../../src/screens/security/cases/case.schema.ts";

const recoveryOf = (fields: Record<string, unknown> = {}) => ({ generation: 1, mode: "consent-required", target: { address: "0x111" }, consented: false, ...fields });
const settlementOf = (fields: Record<string, unknown> = {}) => ({ state: "awaiting-external-payment", network: "ethereum", recovery: recoveryOf(), ...fields });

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

it('reads a security case where a security case recovery leg and role accompany each other (spec/settlement/privateAward.md, "Exact amounts are shown before authorization")', () => {
  expect(caseOf(caseRecordOf({ settlement: settlementOf() }))).toBeDefined();
  expect(caseOf(caseRecordOf({ settlement: settlementOf({ recovery: recoveryOf({ role: "researcher", legIndex: 0 }) }) }))).toBeDefined();
  expect(caseOf(caseRecordOf({ settlement: settlementOf({ recovery: recoveryOf({ role: "fee", legIndex: 1 }) }) }))).toBeDefined();
});

it('refuses a security case where a security case recovery leg and role accompany each other does not hold (spec/settlement/privateAward.md, "Exact amounts are shown before authorization")', () => {
  expect(caseOf(caseRecordOf({ settlement: settlementOf({ recovery: recoveryOf({ role: "researcher" }) }) }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ settlement: settlementOf({ recovery: recoveryOf({ legIndex: 0 }) }) }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ settlement: settlementOf({ recovery: recoveryOf({ role: "fee", legIndex: 0 }) }) }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ settlement: settlementOf({ recovery: recoveryOf({ role: "researcher", legIndex: 1 }) }) }))).toBeUndefined();
});
