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

const analysisOf = (duplicateCaseIds: Array<string>) => ({
  state: "complete",
  summary: "Looks like an earlier report.",
  proposedSeverity: null,
  potentialLoss: null,
  duplicateCaseIds,
  rootCauseKey: null,
  remediation: null,
});

it('reads a security case naming each analysis duplicate once (spec/security/cases.md, "Current technical approvers and triagers request information on the current report version")', () => {
  expect(caseOf(caseRecordOf())).toBeDefined();
  expect(caseOf(caseRecordOf({ analysis: analysisOf([]) }))).toBeDefined();
  expect(caseOf(caseRecordOf({ analysis: analysisOf(["sc_probe0002", "sc_probe0003"]) }))).toBeDefined();
});

it('refuses a security case naming an analysis duplicate twice (spec/security/cases.md, "Current technical approvers and triagers request information on the current report version")', () => {
  expect(caseOf(caseRecordOf({ analysis: analysisOf(["sc_probe0002", "sc_probe0002"]) }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ analysis: analysisOf(["sc_probe0003", "sc_probe0002", "sc_probe0003"]) }))).toBeUndefined();
});
