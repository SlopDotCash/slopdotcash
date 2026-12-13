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

it('reads a security case whose receipt source is a published state (spec/security/cases.md, "A case is received once, from a Slop receipt, a verified GitHub receipt or a confirmed legacy claim")', () => {
  expect(caseOf(caseRecordOf())).toBeDefined();
  expect(caseOf(caseRecordOf({ receivedAtSource: "slop-received" }))).toBeDefined();
  expect(caseOf(caseRecordOf({ receivedAtSource: "maintainer-attested" }))).toBeDefined();
  expect(caseOf(caseRecordOf({ receivedAtSource: null }))).toBeDefined();
});

it('refuses a security case whose receipt source is no published state (spec/security/cases.md, "A case is received once, from a Slop receipt, a verified GitHub receipt or a confirmed legacy claim")', () => {
  expect(caseOf(caseRecordOf({ receivedAtSource: "email" }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ receivedAtSource: "Github-Verified" }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ receivedAtSource: "" }))).toBeUndefined();
});
