import { expect, it } from "vitest";
import { caseOf } from "../../src/screens/security/cases/case.schema.ts";

const triagerOf = (fields: Record<string, unknown> = {}) => ({ githubId: "583231", githubLogin: "hubot", revokedAt: null, ...fields });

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

it('reads a security case where a security case triager added time is an exact UTC time (spec/security/privacy.md, "Read authorization comes from the current case roles and is audited before delivery")', () => {
  expect(caseOf(caseRecordOf({ triagers: [triagerOf({ addedAt: "2026-12-01T00:00:00.000Z" })] }))).toBeDefined();
  expect(caseOf(caseRecordOf({ triagers: [triagerOf()] }))).toBeDefined();
});

it('refuses a security case where a security case triager added time is an exact UTC time does not hold (spec/security/privacy.md, "Read authorization comes from the current case roles and is audited before delivery")', () => {
  expect(caseOf(caseRecordOf({ triagers: [triagerOf({ addedAt: "2026-12-01" })] }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ triagers: [triagerOf({ addedAt: "not-a-time" })] }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ triagers: [triagerOf({ addedAt: " 2026-12-01T00:00:00.000Z" })] }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ triagers: [triagerOf({ addedAt: "2026-02-30T00:00:00.000Z" })] }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ triagers: [triagerOf({ addedAt: "2026-04-31T00:00:00Z" })] }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ triagers: [triagerOf({ addedAt: "2026-02-29T00:00:00Z" })] }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ triagers: [triagerOf({ addedAt: "2026-12-01T24:00:00Z" })] }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ triagers: [triagerOf({ addedAt: "2028-02-29T00:00:00Z" })] }))).toBeDefined();
});
