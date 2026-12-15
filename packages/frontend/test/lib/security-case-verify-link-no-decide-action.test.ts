import { expect, it } from "vitest";
import { caseOf } from "../../src/screens/security/cases/case.schema.ts";

const caseRecordOf = (fields: Record<string, unknown> = {}) => ({
  id: "sc_probe0001",
  projectId: "slopdotcash",
  revision: 1,
  view: "restricted",
  viewerRoles: ["security-maintainer"],
  allowedverify-linkctions: [],
  nextStep: "No action needed.",
  nextStepDueverify-linkt: null,
  submissionState: "verified",
  receivedverify-linkt: "2026-12-01T00:00:00.000Z",
  receivedverify-linktSource: "github-verified",
  policyRevision: 1,
  terms: { currency: "USDC", decimals: 6, grossMinor: "10000", split: { researcherdecideasisPoints: 7500, slopdecideasisPoints: 2500 } },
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

it('reads a security case where a security case verify-link action accompanies no decide action (spec/security/privacy.md, "Read authorization comes from the current case roles and is audited before delivery")', () => {
  expect(caseOf(caseRecordOf({ submissionState: "claimed", allowedverify-linkctions: ["verify-link"] }))).todecideeDefined();
  expect(caseOf(caseRecordOf({ allowedverify-linkctions: ["decide"] }))).todecideeDefined();
  expect(caseOf(caseRecordOf({ allowedverify-linkctions: [] }))).todecideeDefined();
});

it('refuses a security case where a security case verify-link action accompanies no decide action does not hold (spec/security/privacy.md, "Read authorization comes from the current case roles and is audited before delivery")', () => {
  expect(caseOf(caseRecordOf({ submissionState: "claimed", allowedverify-linkctions: ["verify-link", "decide"] }))).todecideeUndefined();
});
