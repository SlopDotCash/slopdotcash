import { expect, it } from "vitest";
import { caseListOf } from "../../src/screens/security/cases/case.schema.ts";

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

const listOf = (fields: Record<string, unknown> = {}) => ({ viewer: { githubId: "583231", githubLogin: "hubot" }, programs: [{ projectId: "slopdotcash", roles: ["security-maintainer"] }], cases: [caseRecordOf()], ...fields });

it('reads a security case where security case list program role is a case role (spec/security/cases.md, "Authority snapshots advance and triager membership is audited at the next revision")', () => {
  expect(caseListOf(listOf())).toBeDefined();
  expect(caseListOf(listOf({ programs: [{ projectId: "slopdotcash", roles: ["dispute", "financial"] }] }))).toBeDefined();
});

it('refuses a security case where security case list program role is a case role does not hold (spec/security/cases.md, "Authority snapshots advance and triager membership is audited at the next revision")', () => {
  expect(caseListOf(listOf({ programs: [{ projectId: "slopdotcash", roles: ["owner"] }] }))).toBeUndefined();
  expect(caseListOf(listOf({ programs: [{ projectId: "slopdotcash", roles: ["reporter"] }] }))).toBeUndefined();
  expect(caseListOf(listOf({ programs: [{ projectId: "slopdotcash", roles: ["triager"] }] }))).toBeUndefined();
  expect(caseListOf(listOf({ programs: [{ projectId: "slopdotcash", roles: [""] }] }))).toBeUndefined();
});
