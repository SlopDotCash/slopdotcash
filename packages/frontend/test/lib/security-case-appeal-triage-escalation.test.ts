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

it('reads a security case whose appeal triage names its escalation reasons (spec/security/cases.md, "Slopbot drafts advice for each appeal and always escalates a private case")', () => {
  expect(caseOf(caseRecordOf())).toBeDefined();
  expect(caseOf(caseRecordOf({ appealTriage: { state: "complete", proposedOutcome: "uphold", rationale: null, confidence: 0.62, escalationReasons: ["private-security-case", "confidence-below-floor"] } }))).toBeDefined();
});

it('refuses a security case whose appeal triage names an unpublished escalation reason (spec/security/cases.md, "Slopbot drafts advice for each appeal and always escalates a private case")', () => {
  expect(caseOf(caseRecordOf({ appealTriage: { state: "complete", proposedOutcome: "uphold", rationale: null, confidence: 0.62, escalationReasons: ["low-confidence"] } }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ appealTriage: { state: "complete", proposedOutcome: "uphold", rationale: null, confidence: 0.62, escalationReasons: ["private-security-case", ""] } }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ appealTriage: { state: "complete", proposedOutcome: "uphold", rationale: null, confidence: 0.62, escalationReasons: ["confidence-below-floor"] } }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ appealTriage: { state: "complete", proposedOutcome: "uphold", rationale: null, confidence: 0.62, escalationReasons: ["private-security-case", "private-security-case"] } }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ appealTriage: { state: "complete", proposedOutcome: "uphold", rationale: null, confidence: 0.62, escalationReasons: ["confidence-below-floor", "private-security-case"] } }))).toBeUndefined();
});
