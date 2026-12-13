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

it('reads a security case where security case remaining transfer amount is canonical base units (spec/settlement/directBounty.md, "A standard award freezes its network, asset and two split amounts")', () => {
  expect(caseOf(caseRecordOf())).toBeDefined();
  expect(caseOf(caseRecordOf({ settlement: { state: "awaiting-external-payment", network: "ethereum", remainingTransfers: [{ recipient: "0x111", amountBase: "7500", role: "researcher" }] } }))).toBeDefined();
});

it('refuses a security case where security case remaining transfer amount is canonical base units does not hold (spec/settlement/directBounty.md, "A standard award freezes its network, asset and two split amounts")', () => {
  expect(caseOf(caseRecordOf({ settlement: { state: "awaiting-external-payment", network: "ethereum", remainingTransfers: [{ recipient: "0x111", amountBase: "07500", role: "researcher" }] } }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ settlement: { state: "awaiting-external-payment", network: "ethereum", remainingTransfers: [{ recipient: "0x111", amountBase: "7.5", role: "researcher" }] } }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ settlement: { state: "awaiting-external-payment", network: "ethereum", remainingTransfers: [{ recipient: "0x111", amountBase: "", role: "researcher" }] } }))).toBeUndefined();
});
