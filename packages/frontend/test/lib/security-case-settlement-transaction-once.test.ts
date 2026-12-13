import { expect, it } from "vitest";
import { caseOf } from "../../src/screens/security/cases/case.schema.ts";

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

it('reads a security case naming each settlement transaction once (spec/settlement/directBounty.md, "Each finalized transaction belongs to one ledger and one exact request")', () => {
  expect(caseOf(caseRecordOf())).toBeDefined();
  expect(caseOf(caseRecordOf({ settlement: { state: "awaiting-external-payment", network: "ethereum", transactionIds: [], confirmedTransactionIds: [] } }))).toBeDefined();
  expect(caseOf(caseRecordOf({ settlement: { state: "paid", network: "ethereum", transactionIds: ["0xabc", "0xdef"], confirmedTransactionIds: ["0xabc", "0xdef"] } }))).toBeDefined();
});

it('refuses a security case naming a settlement transaction twice (spec/settlement/directBounty.md, "Each finalized transaction belongs to one ledger and one exact request")', () => {
  expect(caseOf(caseRecordOf({ settlement: { state: "paid", network: "ethereum", transactionIds: ["0xabc", "0xabc"] } }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ settlement: { state: "paid", network: "ethereum", confirmedTransactionIds: ["0xabc", "0xdef", "0xabc"] } }))).toBeUndefined();
});
