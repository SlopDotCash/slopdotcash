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
  verifiedAt: null,
  ...fields,
});

it('reads a security case where a restricted security case view carries its verified time (spec/security/privacy.md, "Read authorization comes from the current case roles and is audited before delivery")', () => {
  expect(caseOf(caseRecordOf())).toBeDefined();
  expect(caseOf(caseRecordOf({ verifiedAt: "2026-12-01T00:00:00.000Z" }))).toBeDefined();
  expect(caseOf(caseRecordOf({ view: "reporter", viewerRoles: ["reporter"], verifiedAt: undefined }))).toBeDefined();
  expect(caseOf(caseRecordOf({ view: "financial", viewerRoles: ["financial"], payee: { githubLogin: "octocat" }, verifiedAt: undefined }))).toBeDefined();
});

it('refuses a security case where a restricted security case view carries its verified time does not hold (spec/security/privacy.md, "Read authorization comes from the current case roles and is audited before delivery")', () => {
  expect(caseOf(caseRecordOf({ verifiedAt: undefined }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ verifiedAt: "" }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ verifiedAt: "   " }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ verifiedAt: "soon" }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ verifiedAt: "\u200B" }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ verifiedAt: "2026-13-40T99:99:99Z" }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ verifiedAt: " 2026-12-14T09:00:00Z " }))).toBeUndefined();
});
