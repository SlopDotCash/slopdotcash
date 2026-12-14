import { expect, it } from "vitest";
import { caseOf } from "../../src/screens/security/cases/case.schema.ts";

const intakeOf = (fields: Record<string, unknown> = {}) => ({ state: "needs-information", receivedAt: "2026-12-01T00:00:00.000Z", revision: 1, reportVersion: 1, routingState: "pending", reason: null, reviewedAt: null, canReview: false, canForward: true, canRetryScreening: true, canAuthorize: true, canRevise: true, ...fields });
const recoveryOf = (fields: Record<string, unknown> = {}) => ({ generation: 1, mode: "consent-required", target: { id: "w1", address: "0x111", digest: "d1" }, consented: false, payer: "0x999", role: "researcher", legIndex: 0, ...fields });
const settlementOf = (fields: Record<string, unknown> = {}) => ({ state: "awaiting-external-payment", network: "ethereum", generation: 1, transactionIds: [], confirmedTransactionIds: [], remainingTransfers: [], transactionId: null, privacyNotice: "The external wallet signs and sends these transfers. Chain records reveal the payer, recipients, asset and amounts. Slop verifies final receipts and never signs or broadcasts.", ownerRequest: null, recovery: recoveryOf(), ...fields });
const vaultOf = (fields: Record<string, unknown> = {}) => ({ state: "held", network: "ethereum", transactionId: null, privacyNotice: "Chain transactions reveal the vault, GitHub actor number, destination, time and amounts. Never include report data in a transaction.", ownerRequest: null, ...fields });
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


it('reads a security case where a security case recover-payment action accompanies a recovery mode that is not legacy-manual or wallet-required (spec/settlement/privateAward.md, "Direct payment actions require a current financial approver")', () => {
  expect(caseOf(caseRecordOf({ allowedActions: ["recover-payment"], settlement: settlementOf(), paymentState: "awaiting-external-payment" }))).toBeDefined();
  expect(caseOf(caseRecordOf({}))).toBeDefined();
});

it('refuses a security case where a security case recover-payment action accompanies a recovery mode that is not legacy-manual or wallet-required does not hold (spec/settlement/privateAward.md, "Direct payment actions require a current financial approver")', () => {
  expect(caseOf(caseRecordOf({ allowedActions: ["recover-payment"], settlement: settlementOf({ recovery: recoveryOf({ mode: "legacy-manual" }) }), paymentState: "awaiting-external-payment" }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ allowedActions: ["recover-payment"], settlement: settlementOf({ recovery: recoveryOf({ mode: "wallet-required" }) }), paymentState: "awaiting-external-payment" }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ allowedActions: ["recover-payment"], settlement: settlementOf({ recovery: null }), paymentState: "awaiting-external-payment" }))).toBeUndefined();
});
