import { expect, it } from "vitest";
import { caseListOf, caseOf } from "../../src/screens/security/cases/case.schema.ts";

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

it('reads a security case where security case project id names a project (spec/security/cases.md, "A case is received once, from a Slop receipt, a verified GitHub receipt or a confirmed legacy claim")', () => {
  expect(caseOf(caseRecordOf())).toBeDefined();
  expect(caseOf(caseRecordOf({ projectId: "acme-vault" }))).toBeDefined();
});

it('refuses a security case where security case project id names a project does not hold (spec/security/cases.md, "A case is received once, from a Slop receipt, a verified GitHub receipt or a confirmed legacy claim")', () => {
  expect(caseOf(caseRecordOf({ projectId: "Acme-Vault" }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ projectId: "acme_vault" }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ projectId: "-acme" }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ projectId: "" }))).toBeUndefined();
});

it('refuses a case list program that does not name a project (review follow-up)', () => {
  const listOf = (projectId: string) => ({ viewer: { githubId: "583231", githubLogin: "hubot" }, programs: [{ projectId, roles: ["security-maintainer"] }], cases: [caseRecordOf()] });
  expect(caseListOf(listOf("slopdotcash"))).toBeDefined();
  expect(caseListOf(listOf("Acme_Vault"))).toBeUndefined();
  expect(caseListOf(listOf(""))).toBeUndefined();
  expect(caseListOf(listOf("-acme"))).toBeUndefined();
});
