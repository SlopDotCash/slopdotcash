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

it('reads a security case where security case appeal rationale is bounded text (spec/security/cases.md, "Slopbot drafts advice for each appeal and always escalates a private case")', () => {
  expect(caseOf(caseRecordOf())).toBeDefined();
  expect(caseOf(caseRecordOf({ appealTriage: { state: "complete", proposedOutcome: "uphold", rationale: "The loss path was missed.", confidence: 0.62, escalationReasons: [] } }))).toBeDefined();
  expect(caseOf(caseRecordOf({ appealTriage: { state: "running", proposedOutcome: null, rationale: null, confidence: null, escalationReasons: [] } }))).toBeDefined();
});

it('refuses a security case where security case appeal rationale is bounded text does not hold (spec/security/cases.md, "Slopbot drafts advice for each appeal and always escalates a private case")', () => {
  expect(caseOf(caseRecordOf({ appealTriage: { state: "complete", proposedOutcome: "uphold", rationale: "", confidence: 0.62, escalationReasons: [] } }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ appealTriage: { state: "complete", proposedOutcome: "uphold", rationale: " The loss path was missed.", confidence: 0.62, escalationReasons: [] } }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ appealTriage: { state: "complete", proposedOutcome: "uphold", rationale: "x".repeat(4001), confidence: 0.62, escalationReasons: [] } }))).toBeUndefined();
});

it('refuses bounded text made only of format characters (review follow-up)', () => {
  expect(caseOf(caseRecordOf({ appealTriage: { state: "complete", proposedOutcome: null, rationale: "\u200B\u200B", confidence: null, escalationReasons: [] } }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ appealTriage: { state: "complete", proposedOutcome: null, rationale: "\u2060", confidence: null, escalationReasons: [] } }))).toBeUndefined();
});
