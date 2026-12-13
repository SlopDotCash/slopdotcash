import { Schema } from "effect";
import { expect, it } from "vitest";
import { PointsJournal } from "../src/kernels/records/records.schema.ts";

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

const journalOf = (generatedAt: string) => ({
  schemaVersion: "1",
  ruleVersion: "slop-points-v1",
  generatedAt,
  coverage: [],
  revisions: [revisionOf({})],
});

it('reads a journal generated no earlier than its revisions are recorded (spec/points/journal.md, "Revisions bind a key, a recorded rule and a reconciling decision")', () => {
  expect(Schema.is(PointsJournal)(journalOf("2026-12-02T00:00:00.000Z"))).toBe(true);
  expect(Schema.is(PointsJournal)(journalOf("2026-12-03T00:00:00.000Z"))).toBe(true);
});

it('refuses a journal generated before a revision it contains was recorded (spec/points/journal.md, "Revisions bind a key, a recorded rule and a reconciling decision")', () => {
  expect(Schema.is(PointsJournal)(journalOf("2026-12-01T23:59:59.999Z"))).toBe(false);
});

it('refuses a journal generated before a decision it contains takes effect (spec/points/journal.md, "Revisions bind a key, a recorded rule and a reconciling decision")', () => {
  const decision = { sourceId: "PR_42", effectiveAt: "2026-12-05T00:00:00.000Z", reason: "reassessed", delta: 30 };
  const journal = { ...journalOf("2026-12-03T00:00:00.000Z"), revisions: [revisionOf({ decision })] };
  expect(Schema.is(PointsJournal)(journal)).toBe(false);
  expect(Schema.is(PointsJournal)({ ...journal, generatedAt: "2026-12-05T00:00:00.000Z" })).toBe(true);
});
