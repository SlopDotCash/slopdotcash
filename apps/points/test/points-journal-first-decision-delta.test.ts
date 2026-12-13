import { Schema } from "effect";
import { expect, it } from "vitest";
import { PointRevision } from "../src/kernels/records/records.schema.ts";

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

const decision = (delta: number) => ({ sourceId: "PR_42", effectiveAt: "2026-12-01T00:00:00.000Z", reason: "reviewed", delta });

it('reads a first journal decision whose delta is the whole amount (spec/points/journal.md, "Revisions bind a key, a recorded rule and a reconciling decision")', () => {
  expect(Schema.is(PointRevision)(revisionOf({ decision: decision(30) }))).toBe(true);
  expect(Schema.is(PointRevision)(revisionOf({ previous: "b".repeat(64), decision: decision(10) }))).toBe(true);
  expect(Schema.is(PointRevision)(revisionOf({}))).toBe(true);
});

it('refuses a first journal decision whose delta is not the whole amount (spec/points/journal.md, "Revisions bind a key, a recorded rule and a reconciling decision")', () => {
  expect(Schema.is(PointRevision)(revisionOf({ decision: decision(10) }))).toBe(false);
  expect(Schema.is(PointRevision)(revisionOf({ decision: decision(0) }))).toBe(false);
});
