import { expect, it } from "vitest";
import { caseOf } from "../../src/screens/security/cases/case.schema.ts";

const caseRecordOf = (role: string) => ({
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
  paymentState: "awaiting-external-payment",
  paymentRail: "direct",
  settlement: {
    state: "awaiting-external-payment",
    network: "ethereum",
    remainingTransfers: [{ recipient: "0x111", amountBase: "7500", role }],
  },
  paymentNetworks: [],
  paymentDeadline: null,
});

it('reads a security case whose remaining transfer role is a split leg (spec/settlement/directBounty.md, "A standard award freezes its network, asset and two split amounts")', () => {
  expect(caseOf(caseRecordOf("researcher"))).toBeDefined();
  expect(caseOf(caseRecordOf("fee"))).toBeDefined();
});

it('refuses a security case whose remaining transfer role is no split leg (spec/settlement/directBounty.md, "A standard award freezes its network, asset and two split amounts")', () => {
  expect(caseOf(caseRecordOf("slop"))).toBeUndefined();
  expect(caseOf(caseRecordOf("maintainer"))).toBeUndefined();
  expect(caseOf(caseRecordOf("Researcher"))).toBeUndefined();
  expect(caseOf(caseRecordOf(""))).toBeUndefined();
});
