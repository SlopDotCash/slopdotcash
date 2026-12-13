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
const decision = { sourceId: "1234", effectiveAt: "2026-12-01T00:00:00.000Z", reason: "reviewed", delta: 30 };
const revisionOf = (overrides: Record<string, unknown>) => ({
  id: digest,
  previous: null,
  recordedAt: "2026-12-02T00:00:00.000Z",
  sourceDigest: digest,
  sourceRule: "slop-score-v2",
  award: awardOf("merged-pull-request"),
  ...overrides,
});

it('reads a journal revision whose recorded rule fits its category (spec/points/journal.md, "Revisions bind a key, a recorded rule and a reconciling decision")', () => {
  expect(Schema.is(PointRevision)(revisionOf({ sourceRule: "slop-score-v1" }))).toBe(true);
  expect(Schema.is(PointRevision)(revisionOf({ sourceRule: "github-merged-history-v1" }))).toBe(true);
  expect(Schema.is(PointRevision)(revisionOf({ sourceRule: "verified-payout-v1", award: awardOf("payout-received") }))).toBe(true);
  expect(Schema.is(PointRevision)(revisionOf({ sourceRule: "slopbot-penalties-v2", award: awardOf("slopbot-penalty"), penalty, decision }))).toBe(true);
  expect(Schema.is(PointRevision)(revisionOf({ award: awardOf("trace-doubling") }))).toBe(true);
});

it('refuses a journal revision whose recorded rule belongs to another category (spec/points/journal.md, "Revisions bind a key, a recorded rule and a reconciling decision")', () => {
  expect(Schema.is(PointRevision)(revisionOf({ sourceRule: "verified-payout-v1" }))).toBe(false);
  expect(Schema.is(PointRevision)(revisionOf({ sourceRule: "slopbot-penalties-v1" }))).toBe(false);
  expect(Schema.is(PointRevision)(revisionOf({ sourceRule: "slop-score-v2", award: awardOf("payout-received") }))).toBe(false);
  expect(Schema.is(PointRevision)(revisionOf({ sourceRule: "slop-score-v2", award: awardOf("slopbot-penalty"), penalty, decision }))).toBe(false);
  expect(Schema.is(PointRevision)(revisionOf({ sourceRule: "slop-score-v1", award: awardOf("trace-doubling") }))).toBe(false);
  expect(Schema.is(PointRevision)(revisionOf({ sourceRule: "github-merged-history-v1", award: awardOf("trace-doubling") }))).toBe(false);
});
