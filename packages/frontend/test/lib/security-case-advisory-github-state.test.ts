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

it('reads a security case whose advisory GitHub state is a published state (spec/security/cases.md, "A claimed link settles against GitHub when its reporter or a maintainer checks the receipt")', () => {
  expect(caseOf(caseRecordOf())).toBeDefined();
  expect(caseOf(caseRecordOf({ advisory: { repository: "acme/vault", ghsa: "GHSA-2c3f-4g5h-6j7m", url: "https://github.com/acme/vault/security/advisories/GHSA-2c3f-4g5h-6j7m", githubState: "triage" } }))).toBeDefined();
  expect(caseOf(caseRecordOf({ advisory: { repository: "acme/vault", ghsa: "GHSA-2c3f-4g5h-6j7m", url: "https://github.com/acme/vault/security/advisories/GHSA-2c3f-4g5h-6j7m", githubState: null } }))).toBeDefined();
});

it('refuses a security case whose advisory GitHub state is no published state (spec/security/cases.md, "A claimed link settles against GitHub when its reporter or a maintainer checks the receipt")', () => {
  expect(caseOf(caseRecordOf({ advisory: { repository: "acme/vault", ghsa: "GHSA-2c3f-4g5h-6j7m", url: "https://github.com/acme/vault/security/advisories/GHSA-2c3f-4g5h-6j7m", githubState: "open" } }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ advisory: { repository: "acme/vault", ghsa: "GHSA-2c3f-4g5h-6j7m", url: "https://github.com/acme/vault/security/advisories/GHSA-2c3f-4g5h-6j7m", githubState: "Published" } }))).toBeUndefined();
});
