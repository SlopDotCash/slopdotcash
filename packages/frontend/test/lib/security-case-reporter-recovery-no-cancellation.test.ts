import { expect, it } from "vitest";
import { caseOf } from "../../src/screens/security/cases/case.schema.ts";

const recoveryOf = (fields: Record<string, unknown> = {}) => ({ generation: 1, mode: "consent-required", target: { address: "0x111" }, consented: false, ...fields });
const settlementOf = (fields: Record<string, unknown> = {}) => ({ state: "awaiting-external-payment", network: "ethereum", recovery: recoveryOf(), ...fields });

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

it('reads a security case where a reporter security case recovery asks no cancellation (spec/security/privacy.md, "Read authorization comes from the current case roles and is audited before delivery")', () => {
  expect(caseOf(caseRecordOf({ view: "reporter", viewerRoles: ["reporter"], settlement: settlementOf() }))).toBeDefined();
  expect(caseOf(caseRecordOf({ settlement: settlementOf({ recovery: recoveryOf({ payer: "0x222" }) }) }))).toBeDefined();
});

it('refuses a security case where a reporter security case recovery asks no cancellation does not hold (spec/security/privacy.md, "Read authorization comes from the current case roles and is audited before delivery")', () => {
  expect(caseOf(caseRecordOf({ view: "reporter", viewerRoles: ["reporter"], settlement: settlementOf({ recovery: recoveryOf({ cancellationRequest: { chainId: "1", from: "0x222", to: "0x222", nonce: "1", value: "0x0", data: "0x" } }) }) }))).toBeUndefined();
});
