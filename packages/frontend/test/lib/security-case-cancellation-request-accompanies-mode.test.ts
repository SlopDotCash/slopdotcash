import { expect, it } from "vitest";
import { caseOf } from "../../src/screens/security/cases/case.schema.ts";

const recoveryOf = (fields: Record<string, unknown> = {}) => ({ generation: 1, mode: "consent-required", target: { id: "w1", address: "0x111", digest: "d1" }, consented: false, payer: "0x999", role: "researcher", legIndex: 0, ...fields });
const settlementOf = (fields: Record<string, unknown> = {}) => ({ state: "awaiting-external-payment", network: "ethereum", generation: 1, transactionIds: [], confirmedTransactionIds: [], remainingTransfers: [], transactionId: null, privacyNotice: "The external wallet signs and sends these transfers. Chain records reveal the payer, recipients, asset and amounts. Slop verifies final receipts and never signs or broadcasts.", ownerRequest: null, recovery: recoveryOf(), ...fields });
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

it('reads a security case where a security case recovery cancellation request accompanies its cancellation mode (spec/settlement/privateAward.md, "Exact amounts are shown before authorization")', () => {
  expect(caseOf(caseRecordOf({ settlement: settlementOf({ recovery: recoveryOf({ mode: "cancellation-required", consented: true, cancellationRequest: { from: "0x999", to: "0x999", value: "0x0", data: "0x" } }) }) }))).toBeDefined();
  expect(caseOf(caseRecordOf({ settlement: settlementOf() }))).toBeDefined();
  expect(caseOf(caseRecordOf({ view: "reporter", viewerRoles: ["reporter"], settlement: settlementOf({ recovery: recoveryOf({ mode: "cancellation-required", consented: true, payer: undefined }) }) }))).toBeDefined();
});

it('refuses a security case where a security case recovery cancellation request accompanies its cancellation mode does not hold (spec/settlement/privateAward.md, "Exact amounts are shown before authorization")', () => {
  expect(caseOf(caseRecordOf({ settlement: settlementOf({ recovery: recoveryOf({ mode: "cancellation-required", consented: true }) }) }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ view: "reporter", viewerRoles: ["reporter"], settlement: settlementOf({ recovery: recoveryOf({ payer: undefined, cancellationRequest: { from: "0x999", to: "0x999", value: "0x0", data: "0x" } }) }) }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ settlement: settlementOf({ recovery: recoveryOf({ cancellationRequest: { from: "0x999", to: "0x999", value: "0x0", data: "0x" } }) }) }))).toBeUndefined();
});
