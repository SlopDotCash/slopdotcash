import { expect, it } from "vitest";
import { caseOf } from "../../src/screens/security/cases/case.schema.ts";

const eventOf = (redactedContentDigest: unknown) => ({
  revision: 1,
  kind: "disclosure",
  at: "2026-12-01T00:00:00.000Z",
  reason: null,
  detail: { redactedContentDigest, embargoChange: null },
});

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

it('reads a security case disclosure event naming a redacted sha-256 digest (spec/security/remediation.md, "Only separately approved exact redacted content is disclosed, with embargo history")', () => {
  expect(caseOf(caseRecordOf({ events: [eventOf(null)] }))).toBeDefined();
  expect(caseOf(caseRecordOf({ events: [eventOf("a".repeat(64))] }))).toBeDefined();
  expect(caseOf(caseRecordOf({ events: [eventOf("0123456789abcdef".repeat(4))] }))).toBeDefined();
});

it('refuses a security case disclosure event naming no redacted sha-256 digest (spec/security/remediation.md, "Only separately approved exact redacted content is disclosed, with embargo history")', () => {
  expect(caseOf(caseRecordOf({ events: [eventOf("")] }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ events: [eventOf("abc")] }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ events: [eventOf("A".repeat(64))] }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ events: [eventOf("g".repeat(64))] }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ events: [eventOf("a".repeat(63))] }))).toBeUndefined();
  expect(caseOf(caseRecordOf({ events: [eventOf("a".repeat(65))] }))).toBeUndefined();
});
