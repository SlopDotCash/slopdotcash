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

it('reads a security case where security case event revision counts revisions (spec/security/cases.md, "Authority snapshots advance and triager membership is audited at the next revision")', () => {
  expect(caseOf(caseRecordOf())).toBeDefined();
  expect(caseOf(caseRecordOf({ events: [{ revision: 1, kind: "submit", at: "2026-12-01T00:00:00.000Z", reason: null }] }))).toBeDefined();
  expect(caseOf(caseRecordOf({ events: [{ revision: 2, kind: "submit", at: "2026-12-01T00:00:00.000Z", reason: null }] }))).toBeDefined();
});

it('refuses a security case where security case event revision counts revisions does not hold (spec/security/cases.md, "Authority snapshots advance and triager membership is audited at the next revision")', () => {
  expect(caseOf(caseRecordOf({ events: [{ revision: 0, kind: "submit", at: "2026-12-01T00:00:00.000Z", reason: null }] }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ events: [{ revision: 1.5, kind: "submit", at: "2026-12-01T00:00:00.000Z", reason: null }] }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ events: [{ revision: -1, kind: "submit", at: "2026-12-01T00:00:00.000Z", reason: null }] }))).toBeUndefined();
});

it('refuses a case revision that does not count revisions (review follow-up)', () => {
  expect(caseOf(caseRecordOf({ revision: 0 }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ revision: 1.5 }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ revision: -1 }))).toBeUndefined();
});
