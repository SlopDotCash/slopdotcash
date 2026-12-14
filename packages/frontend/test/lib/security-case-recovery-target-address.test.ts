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

const withTarget = (address: unknown) => caseRecordOf({ settlement: { state: "awaiting-external-payment", network: "ethereum", recovery: { generation: 1, mode: "resume-original", target: { address }, consented: true } } });

it('reads a security case recovery target naming a wallet address (spec/settlement/directBounty.md, "A recovered request changes only an unpaid leg after exact retirement")', () => {
  expect(caseOf(caseRecordOf())).toBeDefined();
  expect(caseOf(withTarget(`0x${"1".repeat(40)}`))).toBeDefined();
  expect(caseOf(withTarget(`0X${"aB".repeat(20)}`))).toBeDefined();
  expect(caseOf(withTarget("11111111111111111111111111111111"))).toBeDefined();
  expect(caseOf(withTarget("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"))).toBeDefined();
});

it('refuses a security case recovery target naming no wallet address (spec/settlement/directBounty.md, "A recovered request changes only an unpaid leg after exact retirement")', () => {
  expect(caseOf(withTarget(""))).toBeUndefined();
  expect(caseOf(withTarget(` 0x${"1".repeat(40)}`))).toBeUndefined();
  expect(caseOf(withTarget("0x111"))).toBeUndefined();
  expect(caseOf(withTarget(`0x${"1".repeat(39)}`))).toBeUndefined();
  expect(caseOf(withTarget(`0x${"1".repeat(41)}`))).toBeUndefined();
  expect(caseOf(withTarget(`0x${"g".repeat(40)}`))).toBeUndefined();
  expect(caseOf(withTarget("1".repeat(31)))).toBeUndefined();
  expect(caseOf(withTarget("0".repeat(32)))).toBeUndefined();
  expect(caseOf(withTarget("O".repeat(32)))).toBeUndefined();
  expect(caseOf(withTarget("current payout wallet"))).toBeUndefined();
});
