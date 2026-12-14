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

const withRecipient = (recipient: unknown) => caseRecordOf({ settlement: { state: "awaiting-external-payment", network: "ethereum", remainingTransfers: [{ recipient, amountBase: "7500", role: "researcher" }] } });

it('reads a security case remaining transfer naming a wallet address (spec/settlement/directBounty.md, "A standard award freezes its network, asset and two split amounts")', () => {
  expect(caseOf(caseRecordOf())).toBeDefined();
  expect(caseOf(withRecipient(`0x${"1".repeat(40)}`))).toBeDefined();
  expect(caseOf(withRecipient(`0x${"aB".repeat(20)}`))).toBeDefined();
  expect(caseOf(withRecipient("11111111111111111111111111111111"))).toBeDefined();
  expect(caseOf(withRecipient("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"))).toBeDefined();
});

it('refuses a security case remaining transfer naming no wallet address (spec/settlement/directBounty.md, "A standard award freezes its network, asset and two split amounts")', () => {
  expect(caseOf(withRecipient(""))).toBeUndefined();
  expect(caseOf(withRecipient("0x111"))).toBeUndefined();
  expect(caseOf(withRecipient(`0x${"1".repeat(39)}`))).toBeUndefined();
  expect(caseOf(withRecipient(`0x${"1".repeat(41)}`))).toBeUndefined();
  expect(caseOf(withRecipient(`0x${"g".repeat(40)}`))).toBeUndefined();
  expect(caseOf(withRecipient("1".repeat(31)))).toBeUndefined();
  expect(caseOf(withRecipient("0".repeat(32)))).toBeUndefined();
  expect(caseOf(withRecipient("recipient"))).toBeUndefined();
});
