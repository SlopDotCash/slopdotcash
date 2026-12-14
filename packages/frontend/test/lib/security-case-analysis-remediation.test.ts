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

it('reads a security case where security case analysis remediation is bounded text (spec/security/cases.md, "A technical decision records the finding, duplicate identity and relatedness")', () => {
  expect(caseOf(caseRecordOf())).toBeDefined();
  expect(caseOf(caseRecordOf({ analysis: { state: "complete", summary: null, proposedSeverity: null, potentialLoss: null, duplicateCaseIds: [], rootCauseKey: null, remediation: "Round down." } }))).toBeDefined();
  expect(caseOf(caseRecordOf({ analysis: { state: "running", summary: null, proposedSeverity: null, potentialLoss: null, duplicateCaseIds: [], rootCauseKey: null, remediation: null } }))).toBeDefined();
});

it('refuses a security case where security case analysis remediation is bounded text does not hold (spec/security/cases.md, "A technical decision records the finding, duplicate identity and relatedness")', () => {
  expect(caseOf(caseRecordOf({ analysis: { state: "complete", summary: null, proposedSeverity: null, potentialLoss: null, duplicateCaseIds: [], rootCauseKey: null, remediation: "" } }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ analysis: { state: "complete", summary: null, proposedSeverity: null, potentialLoss: null, duplicateCaseIds: [], rootCauseKey: null, remediation: " Round down." } }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ analysis: { state: "complete", summary: null, proposedSeverity: null, potentialLoss: null, duplicateCaseIds: [], rootCauseKey: null, remediation: "x".repeat(4001) } }))).toBeUndefined();
});

it('refuses bounded text made only of format characters (review follow-up)', () => {
  expect(caseOf(caseRecordOf({ analysis: { state: "complete", summary: null, proposedSeverity: null, potentialLoss: null, duplicateCaseIds: [], rootCauseKey: null, remediation: "\u200B\u200B" } }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ analysis: { state: "complete", summary: null, proposedSeverity: null, potentialLoss: null, duplicateCaseIds: [], rootCauseKey: null, remediation: "\u2060" } }))).toBeUndefined();
});
