import { Schema } from "effect";
import { expect, it } from "vitest";
import { PointRevision, PointsJournal } from "../src/kernels/records/records.schema.ts";

const digest = "a".repeat(64);
const revisionOf = (overrides: Record<string, unknown>) => ({
  id: digest,
  previous: null,
  recordedAt: "2026-12-02T00:00:00.000Z",
  sourceDigest: digest,
  sourceRule: "slop-score-v2",
  award: {
    key: digest,
    actor: { id: "1234", login: "octocat" },
    projectId: "eliza",
    category: "merged-pull-request",
    amount: 30,
    occurredAt: "2026-12-01T00:00:00.000Z",
    sourceId: "PR_42",
    sourceUrl: "https://github.com/elizaOS/eliza/pull/42",
    workUnitId: "wu_42",
    provisional: false,
  },
  ...overrides,
});
const journalOf = (revisions: ReadonlyArray<Record<string, unknown>>) => ({
  schemaVersion: "1",
  ruleVersion: "slop-points-v1",
  generatedAt: "2026-12-03T00:00:00.000Z",
  coverage: [],
  revisions,
});

const penaltyOf = (overrides: Record<string, unknown>) => revisionOf({
  sourceRule: "slopbot-penalties-v1",
  award: { ...revisionOf({}).award, category: "slopbot-penalty", amount: -10, sourceId: "PR_42", workUnitId: "PR_42:penalty" },
  penalty: { category: "spam", debit: 10, reversedAt: null, reversal: null },
  decision: { sourceId: "PR_42", effectiveAt: "2026-12-01T00:00:00.000Z", reason: "penalty", delta: -10 },
  ...overrides,
});

it('reads a journal penalty revision keeping its penalty (spec/points/journal.md, "Revisions bind a key, a recorded rule and a reconciling decision")', () => {
  const second = penaltyOf({ id: "b".repeat(64), previous: digest });
  expect(Schema.is(PointsJournal)(journalOf([penaltyOf({}), second]))).toBe(true);
});

it('refuses a journal penalty revision changing or dropping its penalty (spec/points/journal.md, "Revisions bind a key, a recorded rule and a reconciling decision")', () => {
  const changed = penaltyOf({ id: "b".repeat(64), previous: digest, penalty: { category: "spam", debit: 20, reversedAt: null, reversal: null } });
  const dropped = penaltyOf({ id: "b".repeat(64), previous: digest, penalty: undefined });
  expect(Schema.is(PointsJournal)(journalOf([penaltyOf({}), changed]))).toBe(false);
  expect(Schema.is(PointsJournal)(journalOf([penaltyOf({}), dropped]))).toBe(false);
});
