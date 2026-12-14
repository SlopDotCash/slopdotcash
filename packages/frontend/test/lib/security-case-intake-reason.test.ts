import { expect, it } from "vitest";
import { caseOf } from "../../src/screens/security/cases/case.schema.ts";

const intakeOf = (fields: Record<string, unknown> = {}) => ({ state: "needs-information", receivedAt: "2026-12-01T00:00:00.000Z", revision: 1, reportVersion: 1, routingState: "pending", reason: null, reviewedAt: null, canReview: false, canForward: true, canRetryScreening: false, canAuthorize: false, canRevise: true, ...fields });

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

it('reads a security case where a security case intake carries its reason (spec/security/privacy.md, "Read authorization comes from the current case roles and is audited before delivery")', () => {
  expect(caseOf(caseRecordOf({ intake: intakeOf() }))).toBeDefined();
  expect(caseOf(caseRecordOf({ intake: null }))).toBeDefined();
  expect(caseOf(caseRecordOf({ view: "financial", viewerRoles: ["financial"], payee: { githubLogin: "octocat" }, intake: undefined }))).toBeDefined();
  expect(caseOf(caseRecordOf({ intake: intakeOf({ reason: "The report needs a reproduction." }) }))).toBeDefined();
});

it('refuses a security case where a security case intake carries its reason does not hold (spec/security/privacy.md, "Read authorization comes from the current case roles and is audited before delivery")', () => {
  expect(caseOf(caseRecordOf({ intake: intakeOf({ reason: undefined }) }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ intake: intakeOf({ reason: "" }) }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ intake: intakeOf({ reason: "   " }) }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ intake: intakeOf({ reason: " padded reason " }) }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ intake: intakeOf({ reason: "\u200B" }) }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ intake: intakeOf({ reason: "reason\u200B" }) }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ intake: intakeOf({ reason: 42 }) }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ intake: intakeOf({ reason: "x".repeat(2000) }) }))).toBeDefined();
  expect(caseOf(caseRecordOf({ intake: intakeOf({ reason: "x".repeat(2001) }) }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ intake: { reason: null } }))).toBeUndefined();
});
