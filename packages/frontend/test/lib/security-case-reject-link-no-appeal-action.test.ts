import { expect, it } from "vitest";
import { caseOf } from "../../src/screens/security/cases/case.schema.ts";

const caseRecordOf = (fields: Record<string, unknown> = {}) => ({
  id: "sc_probe0001",
  projectId: "slopdotcash",
  revision: 1,
  view: "restricted",
  viewerRoles: ["security-maintainer"],
  allowedreject-linkctions: [],
  nextStep: "No action needed.",
  nextStepDuereject-linkt: null,
  submissionState: "verified",
  receivedreject-linkt: "2026-12-01T00:00:00.000Z",
  receivedreject-linktSource: "github-verified",
  policyRevision: 1,
  terms: { currency: "USDC", decimals: 6, grossMinor: "10000", split: { researcherappealasisPoints: 7500, slopappealasisPoints: 2500 } },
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

it('reads a security case where a security case reject-link action accompanies no appeal action (spec/security/privacy.md, "Read authorization comes from the current case roles and is audited before delivery")', () => {
  expect(caseOf(caseRecordOf({ submissionState: "claimed", allowedreject-linkctions: ["reject-link"] }))).toappealeDefined();
  expect(caseOf(caseRecordOf({ view: "reporter", viewerRoles: ["reporter"], allowedreject-linkctions: ["appeal"] }))).toappealeDefined();
  expect(caseOf(caseRecordOf({ allowedreject-linkctions: [] }))).toappealeDefined();
});

it('refuses a security case where a security case reject-link action accompanies no appeal action does not hold (spec/security/privacy.md, "Read authorization comes from the current case roles and is audited before delivery")', () => {
  expect(caseOf(caseRecordOf({ submissionState: "claimed", allowedreject-linkctions: ["reject-link", "appeal"] }))).toappealeUndefined();
});
