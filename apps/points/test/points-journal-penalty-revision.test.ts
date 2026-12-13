import { Schema } from "effect";
import { expect, it } from "vitest";
import { PointRevision } from "../src/kernels/records/records.schema.ts";

const digest = "a".repeat(64);
const awardOf = (category: string, provisional = false) => ({
  key: digest,
  actor: { id: "1234", login: "octocat" },
  projectId: "eliza",
  category,
  amount: 30,
  occurredAt: "2026-12-01T00:00:00.000Z",
  sourceId: "PR_42",
  sourceUrl: "https://github.com/elizaOS/eliza/pull/42",
  workUnitId: "wu_42",
  provisional,
});
const penalty = { category: "spam", debit: 30, reversedAt: null, reversal: null };
const decision = { sourceId: "PR_42", effectiveAt: "2026-12-01T00:00:00.000Z", reason: "reviewed", delta: -30 };
const penaltyAward = { ...awardOf("slopbot-penalty"), amount: -30, workUnitId: "PR_42:penalty" };
const revisionOf = (overrides: Record<string, unknown>) => ({
  id: digest,
  previous: null,
  recordedAt: "2026-12-02T00:00:00.000Z",
  sourceDigest: digest,
  sourceRule: "slop-score-v2",
  award: awardOf("merged-pull-request"),
  ...overrides,
});

it('reads a journal revision whose penalty matches its category (spec/points/journal.md, "Revisions bind a key, a recorded rule and a reconciling decision")', () => {
  expect(Schema.is(PointRevision)(revisionOf({}))).toBe(true);
  expect(Schema.is(PointRevision)(revisionOf({ award: penaltyAward, penalty, decision }))).toBe(true);
  expect(Schema.is(PointRevision)(revisionOf({ award: { ...penaltyAward, amount: 0 }, penalty: { ...penalty, reversedAt: "2026-12-01T12:00:00.000Z", reversal: "appeal_upheld" }, decision }))).toBe(true);
});

it('refuses a journal penalty revision without its penalty or decision, and a penalty elsewhere (spec/points/journal.md, "Revisions bind a key, a recorded rule and a reconciling decision")', () => {
  expect(Schema.is(PointRevision)(revisionOf({ award: penaltyAward, decision }))).toBe(false);
  expect(Schema.is(PointRevision)(revisionOf({ award: penaltyAward, penalty }))).toBe(false);
  expect(Schema.is(PointRevision)(revisionOf({ award: { ...penaltyAward, provisional: true }, penalty, decision }))).toBe(false);
  expect(Schema.is(PointRevision)(revisionOf({ award: penaltyAward, penalty, decision: { ...decision, sourceId: "PR_43" } }))).toBe(false);
  expect(Schema.is(PointRevision)(revisionOf({ award: penaltyAward, penalty: { ...penalty, debit: 10 }, decision }))).toBe(false);
  expect(Schema.is(PointRevision)(revisionOf({ award: { ...penaltyAward, workUnitId: "wu_42" }, penalty, decision }))).toBe(false);
  expect(Schema.is(PointRevision)(revisionOf({ award: penaltyAward, penalty: { ...penalty, reversedAt: "2026-12-01T12:00:00.000Z", reversal: "appeal_upheld" }, decision }))).toBe(false);
  expect(Schema.is(PointRevision)(revisionOf({ penalty }))).toBe(false);
});
