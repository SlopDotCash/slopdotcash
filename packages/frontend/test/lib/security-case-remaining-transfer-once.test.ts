import { expect, it } from "vitest";
import { caseOf } from "../../src/screens/security/cases/case.schema.ts";

const settlementOf = (remainingTransfers: unknown) => ({
  state: "awaiting-external-payment",
  network: "base",
  remainingTransfers,
});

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

const researcher = { recipient: "0xaaa", amountBase: "7500", role: "researcher" };
const fee = { recipient: "0xbbb", amountBase: "2500", role: "fee" };

it('reads a security case settlement naming each remaining transfer role once (spec/settlement/directBounty.md, "A standard award freezes its network, asset and two split amounts")', () => {
  expect(caseOf(caseRecordOf({ settlement: settlementOf([]) }))).toBeDefined();
  expect(caseOf(caseRecordOf({ settlement: settlementOf([researcher]) }))).toBeDefined();
  expect(caseOf(caseRecordOf({ settlement: settlementOf([researcher, fee]) }))).toBeDefined();
});

it('refuses a security case settlement naming a remaining transfer role twice (spec/settlement/directBounty.md, "A standard award freezes its network, asset and two split amounts")', () => {
  expect(caseOf(caseRecordOf({ settlement: settlementOf([researcher, { ...researcher, recipient: "0xccc" }]) }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ settlement: settlementOf([fee, { ...fee, amountBase: "100" }]) }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ settlement: settlementOf([researcher, fee, researcher]) }))).toBeUndefined();
});
