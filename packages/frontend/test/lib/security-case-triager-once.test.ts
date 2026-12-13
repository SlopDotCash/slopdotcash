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

const triagerOf = (githubId: string, githubLogin: string, revokedAt: string | null = null) => ({ githubId, githubLogin, revokedAt });

it('reads a security case naming each triager once (spec/security/cases.md, "Authority snapshots advance and triager membership is audited at the next revision")', () => {
  expect(caseOf(caseRecordOf())).toBeDefined();
  expect(caseOf(caseRecordOf({ triagers: [] }))).toBeDefined();
  expect(caseOf(caseRecordOf({ triagers: [triagerOf("101", "octocat"), triagerOf("202", "hubot", "2026-12-02T00:00:00.000Z")] }))).toBeDefined();
});

it('refuses a security case naming a triager twice (spec/security/cases.md, "Authority snapshots advance and triager membership is audited at the next revision")', () => {
  expect(caseOf(caseRecordOf({ triagers: [triagerOf("101", "octocat"), triagerOf("101", "octocat")] }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ triagers: [triagerOf("101", "octocat"), triagerOf("202", "hubot"), triagerOf("101", "octocat", "2026-12-02T00:00:00.000Z")] }))).toBeUndefined();
});
