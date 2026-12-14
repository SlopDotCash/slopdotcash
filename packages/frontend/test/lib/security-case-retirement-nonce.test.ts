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

const withNonce = (retirementNonce: unknown) => caseRecordOf({ settlement: { state: "awaiting-external-payment", network: "ethereum", recovery: { generation: 1, mode: "retirement-required", retirementNonce } } });

it('reads a security case recovery naming a retirement nonce quantity (spec/settlement/directBounty.md, "A recovered request changes only an unpaid leg after exact retirement")', () => {
  expect(caseOf(caseRecordOf())).toBeDefined();
  expect(caseOf(withNonce("0x0"))).toBeDefined();
  expect(caseOf(withNonce("0xa"))).toBeDefined();
  expect(caseOf(withNonce("0x1234567890abcdef"))).toBeDefined();
  expect(caseOf(withNonce("0"))).toBeDefined();
  expect(caseOf(withNonce("42"))).toBeDefined();
});

it('refuses a security case recovery naming no retirement nonce quantity (spec/settlement/directBounty.md, "A recovered request changes only an unpaid leg after exact retirement")', () => {
  expect(caseOf(withNonce(""))).toBeUndefined();
  expect(caseOf(withNonce(" 0x1"))).toBeUndefined();
  expect(caseOf(withNonce("0x"))).toBeUndefined();
  expect(caseOf(withNonce("0x1234567890abcdef0"))).toBeUndefined();
  expect(caseOf(withNonce("01"))).toBeUndefined();
  expect(caseOf(withNonce("-1"))).toBeUndefined();
  expect(caseOf(withNonce("1.0"))).toBeUndefined();
  expect(caseOf(withNonce("nonce"))).toBeUndefined();
});
