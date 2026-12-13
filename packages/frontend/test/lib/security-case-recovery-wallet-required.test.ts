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

it('reads a security case where a wallet-required security case recovery names no target (spec/settlement/directBounty.md, "A recovered request changes only an unpaid leg after exact retirement")', () => {
  expect(caseOf(caseRecordOf())).toBeDefined();
  expect(caseOf(caseRecordOf({ paymentState: "awaiting-external-payment", settlement: { state: "awaiting-external-payment", network: "ethereum", recovery: { generation: 0, mode: "wallet-required", target: null, consented: false } } }))).toBeDefined();
  expect(caseOf(caseRecordOf({ paymentState: "awaiting-external-payment", settlement: { state: "awaiting-external-payment", network: "ethereum", recovery: { generation: 0, mode: "resume-original", target: { address: "0x1111111111111111111111111111111111111111" }, consented: true } } }))).toBeDefined();
});

it('refuses a security case where a wallet-required security case recovery names no target does not hold (spec/settlement/directBounty.md, "A recovered request changes only an unpaid leg after exact retirement")', () => {
  expect(caseOf(caseRecordOf({ paymentState: "awaiting-external-payment", settlement: { state: "awaiting-external-payment", network: "ethereum", recovery: { generation: 0, mode: "wallet-required", target: { address: "0x1111111111111111111111111111111111111111" }, consented: false } } }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ paymentState: "awaiting-external-payment", settlement: { state: "awaiting-external-payment", network: "ethereum", recovery: { generation: 0, mode: "wallet-required", target: null, consented: true } } }))).toBeUndefined();
});
