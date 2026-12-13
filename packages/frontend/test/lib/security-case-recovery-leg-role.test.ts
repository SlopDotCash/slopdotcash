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

it('reads a security case where security case recovery leg names its role (spec/settlement/directBounty.md, "A recovered request changes only an unpaid leg after exact retirement")', () => {
  expect(caseOf(caseRecordOf())).toBeDefined();
  expect(caseOf(caseRecordOf({ settlement: { state: "awaiting-external-payment", network: "ethereum", recovery: { generation: 0, mode: "resume-original", legIndex: 0, role: "researcher" } } }))).toBeDefined();
  expect(caseOf(caseRecordOf({ settlement: { state: "awaiting-external-payment", network: "ethereum", recovery: { generation: 0, mode: "fee-pending", legIndex: 1, role: "fee" } } }))).toBeDefined();
  expect(caseOf(caseRecordOf({ settlement: { state: "awaiting-external-payment", network: "ethereum", recovery: { generation: 0, mode: "wallet-required" } } }))).toBeDefined();
});

it('refuses a security case where security case recovery leg names its role does not hold (spec/settlement/directBounty.md, "A recovered request changes only an unpaid leg after exact retirement")', () => {
  expect(caseOf(caseRecordOf({ settlement: { state: "awaiting-external-payment", network: "ethereum", recovery: { generation: 0, mode: "resume-original", legIndex: 0, role: "fee" } } }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ settlement: { state: "awaiting-external-payment", network: "ethereum", recovery: { generation: 0, mode: "fee-pending", legIndex: 1, role: "researcher" } } }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ settlement: { state: "awaiting-external-payment", network: "ethereum", recovery: { generation: 0, mode: "resume-original", role: "bogus" } } }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ settlement: { state: "awaiting-external-payment", network: "ethereum", recovery: { generation: 0, mode: "resume-original", legIndex: 1 } } }))).toBeUndefined();
});
