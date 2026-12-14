import { expect, it } from "vitest";
import { caseOf } from "../../src/screens/security/cases/case.schema.ts";

const settlementOf = (fields: Record<string, unknown> = {}) => ({ state: "awaiting-external-payment", network: "ethereum", transactionId: null, privacyNotice: "The external wallet signs and sends these transfers. Chain records reveal the payer, recipients, asset and amounts. Slop verifies final receipts and never signs or broadcasts.", ownerRequest: null, ...fields });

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

it('reads a security case where a security case settlement generation accompanies its transactions (spec/settlement/privateAward.md, "Exact amounts are shown before authorization")', () => {
  expect(caseOf(caseRecordOf({ settlement: settlementOf() }))).toBeDefined();
  expect(caseOf(caseRecordOf({ settlement: settlementOf({ generation: 1, transactionIds: [], confirmedTransactionIds: [], remainingTransfers: [], recovery: null }) }))).toBeDefined();
  expect(caseOf(caseRecordOf({ settlement: null }))).toBeDefined();
});

it('refuses a security case where a security case settlement generation accompanies its transactions does not hold (spec/settlement/privateAward.md, "Exact amounts are shown before authorization")', () => {
  expect(caseOf(caseRecordOf({ settlement: settlementOf({ generation: 1 }) }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ settlement: settlementOf({ transactionIds: [] }) }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ settlement: settlementOf({ recovery: null }) }))).toBeUndefined();
});
