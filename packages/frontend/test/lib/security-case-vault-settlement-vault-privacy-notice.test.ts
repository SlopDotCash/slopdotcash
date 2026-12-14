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

it('reads a security case where a vault security case settlement carries the vault privacy notice (spec/settlement/privateAward.md, "Exact amounts are shown before authorization")', () => {
  expect(caseOf(caseRecordOf({ paymentRail: "escrow", settlement: vaultOf() }))).toBeDefined();
  expect(caseOf(caseRecordOf({ paymentRail: "escrow", settlement: vaultOf({ state: "paid", transactionId: "0xabc" }) }))).toBeDefined();
  expect(caseOf(caseRecordOf({ settlement: settlementOf() }))).toBeDefined();
});

it('refuses a security case where a vault security case settlement carries the vault privacy notice does not hold (spec/settlement/privateAward.md, "Exact amounts are shown before authorization")', () => {
  expect(caseOf(caseRecordOf({ paymentRail: "escrow", settlement: vaultOf({ privacyNotice: "The external wallet signs and sends these transfers. Chain records reveal the payer, recipients, asset and amounts. Slop verifies final receipts and never signs or broadcasts." }) }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ paymentRail: "escrow", settlement: vaultOf({ ownerRequest: undefined }) }))).toBeUndefined();
});

it('refuses a settlement whose generation and payment rail disagree (review follow-up)', () => {
  expect(caseOf(caseRecordOf({ settlement: settlementOf(), paymentRail: "escrow" }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ settlement: vaultOf(), paymentRail: "direct" }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ settlement: vaultOf(), paymentRail: "unavailable" }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ settlement: settlementOf(), paymentRail: "direct" }))).toBeDefined();
  expect(caseOf(caseRecordOf({ settlement: vaultOf(), paymentRail: "escrow" }))).toBeDefined();
});
