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

const recoveryOf = (fields: Record<string, unknown> = {}) => ({
  settlement: {
    state: "awaiting-external-payment",
    network: "solana",
    recovery: { generation: 1, mode: "signature-required", ...fields },
  },
});

it('reads a security case naming each recovery message and transaction once (spec/settlement/directBounty.md, "Paid legs and prior intent generations remain permanent")', () => {
  expect(caseOf(caseRecordOf())).toBeDefined();
  expect(caseOf(caseRecordOf(recoveryOf({ messages: [], transactionIds: [] })))).toBeDefined();
  expect(caseOf(caseRecordOf(recoveryOf({
    messages: [{ messageId: "msg-a", message: "aaa" }, { messageId: "msg-b", message: "bbb" }],
    transactionIds: ["tx-a", "tx-b"],
  })))).toBeDefined();
});

it('refuses a security case naming a recovery message or transaction twice (spec/settlement/directBounty.md, "Paid legs and prior intent generations remain permanent")', () => {
  expect(caseOf(caseRecordOf(recoveryOf({
    messages: [{ messageId: "msg-a", message: "aaa" }, { messageId: "msg-a", message: "aaa" }],
  })))).toBeUndefined();
  expect(caseOf(caseRecordOf(recoveryOf({ transactionIds: ["tx-a", "tx-b", "tx-a"] })))).toBeUndefined();
});
