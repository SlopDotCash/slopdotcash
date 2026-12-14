import { expect, it } from "vitest";
import { caseOf } from "../../src/screens/security/cases/case.schema.ts";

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

it('reads a security case where a wallet-required security case recovery names no payer (spec/settlement/privateAward.md, "Exact amounts are shown before authorization")', () => {
  expect(caseOf(caseRecordOf({ settlement: settlementOf({ recovery: recoveryOf({ mode: "wallet-required", target: null, role: undefined, legIndex: undefined, payer: undefined }) }) }))).toBeDefined();
  expect(caseOf(caseRecordOf({ settlement: settlementOf() }))).toBeDefined();
});

it('refuses a security case where a wallet-required security case recovery names no payer does not hold (spec/settlement/privateAward.md, "Exact amounts are shown before authorization")', () => {
  expect(caseOf(caseRecordOf({ settlement: settlementOf({ recovery: recoveryOf({ mode: "wallet-required", target: null, role: undefined, legIndex: undefined }) }) }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ settlement: settlementOf({ recovery: recoveryOf({ mode: "wallet-required", target: null, role: undefined, legIndex: undefined, payer: undefined, messages: [{ messageId: "m1", message: "sign" }] }) }) }))).toBeUndefined();
});

it('refuses a wallet-required recovery carrying any payment or leg field (review follow-up)', () => {
  const waiting = { mode: "wallet-required", target: null, role: undefined, legIndex: undefined, payer: undefined };
  expect(caseOf(caseRecordOf({ settlement: settlementOf({ recovery: recoveryOf({ ...waiting, transactionIds: ["0xabc"] }) }) }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ settlement: settlementOf({ recovery: recoveryOf({ ...waiting, retirementNonce: "7" }) }) }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ settlement: settlementOf({ recovery: recoveryOf({ ...waiting, cancellationRequest: { from: "0x999" } }) }) }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ settlement: settlementOf({ recovery: recoveryOf({ ...waiting, role: "researcher", legIndex: 0 }) }) }))).toBeUndefined();
});
