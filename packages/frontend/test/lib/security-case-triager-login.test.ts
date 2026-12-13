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

it('reads a security case whose triager names a GitHub login (spec/security/cases.md, "Authority snapshots advance and triager membership is audited at the next revision")', () => {
  expect(caseOf(caseRecordOf())).toBeDefined();
  expect(caseOf(caseRecordOf({ triagers: [{ githubId: "583231", githubLogin: "hubot", revokedAt: null }] }))).toBeDefined();
});

it('refuses a security case whose triager names no GitHub login (spec/security/cases.md, "Authority snapshots advance and triager membership is audited at the next revision")', () => {
  expect(caseOf(caseRecordOf({ triagers: [{ githubId: "583231", githubLogin: "-hubot", revokedAt: null }] }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ triagers: [{ githubId: "583231", githubLogin: "hu--bot", revokedAt: null }] }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ triagers: [{ githubId: "583231", githubLogin: "" , revokedAt: null }] }))).toBeUndefined();
});
