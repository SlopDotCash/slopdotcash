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


it('reads a security case where a security case maintainer decide-related-party action accompanies an assign-triager action (spec/security/privacy.md, "Read authorization comes from the current case roles and is audited before delivery")', () => {
  expect(caseOf(caseRecordOf({ view: "restricted", viewerRoles: ["dispute", "security-maintainer"], allowedActions: ["assign-triager", "revoke-triager", "decide-related-party"], relatedPartyReview: "pending", receiptState: "confirmed", awardState: "pending" }))).toBeDefined();
  expect(caseOf(caseRecordOf({ view: "restricted", viewerRoles: ["dispute"], allowedActions: ["decide-related-party"], relatedPartyReview: "pending", receiptState: "confirmed", awardState: "pending" }))).toBeDefined();
  expect(caseOf(caseRecordOf({ allowedActions: [] }))).toBeDefined();
});

it('refuses a security case where a security case maintainer decide-related-party action accompanies an assign-triager action does not hold (spec/security/privacy.md, "Read authorization comes from the current case roles and is audited before delivery")', () => {
  expect(caseOf(caseRecordOf({ view: "restricted", viewerRoles: ["dispute", "security-maintainer"], allowedActions: ["revoke-triager", "decide-related-party"], relatedPartyReview: "pending", receiptState: "confirmed", awardState: "pending" }))).toBeUndefined();
});
