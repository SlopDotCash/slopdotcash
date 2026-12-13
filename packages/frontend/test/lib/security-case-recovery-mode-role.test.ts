import { expect, it } from "vitest";
import { caseOf } from "../../src/screens/security/cases/case.schema.ts";

const modes = [
  "wallet-required",
  "expiry-required",
  "history-check",
  "signature-required",
  "payment-found",
  "resume-original",
  "legacy-manual",
  "consent-required",
  "fee-pending",
  "retirement-required",
  "payer-review",
  "cancellation-required",
];

const caseRecordOf = (mode: string, role?: string) => ({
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
    recovery: { generation: 1, mode, ...(role === undefined ? {} : { role }) },
  },
  paymentNetworks: [],
  paymentDeadline: null,
});

it('reads a security case whose recovery mode and role are published (spec/settlement/directBounty.md, "A recovered request changes only an unpaid leg after exact retirement")', () => {
  for (const mode of modes) expect(caseOf(caseRecordOf(mode))).toBeDefined();
  expect(caseOf(caseRecordOf("fee-pending", "researcher"))).toBeDefined();
  expect(caseOf(caseRecordOf("fee-pending", "fee"))).toBeDefined();
});

it('refuses a security case whose recovery mode or role is unpublished (spec/settlement/directBounty.md, "A recovered request changes only an unpaid leg after exact retirement")', () => {
  expect(caseOf(caseRecordOf("retirement-unproven"))).toBeUndefined();
  expect(caseOf(caseRecordOf("wallet"))).toBeUndefined();
  expect(caseOf(caseRecordOf("Wallet-required"))).toBeUndefined();
  expect(caseOf(caseRecordOf(""))).toBeUndefined();
  expect(caseOf(caseRecordOf("fee-pending", "slop"))).toBeUndefined();
  expect(caseOf(caseRecordOf("fee-pending", "maintainer"))).toBeUndefined();
  expect(caseOf(caseRecordOf("fee-pending", "Researcher"))).toBeUndefined();
});
