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

const decision = (effectiveAt: string) => ({ sourceId: "PR_42", effectiveAt, reason: "reviewed", delta: 30 });

it('reads a journal decision effective no later than its recording (spec/points/journal.md, "Revisions bind a key, a recorded rule and a reconciling decision")', () => {
  expect(Schema.is(PointRevision)(revisionOf({ decision: decision("2026-12-01T00:00:00.000Z") }))).toBe(true);
  expect(Schema.is(PointRevision)(revisionOf({ decision: decision("2026-12-02T00:00:00.000Z") }))).toBe(true);
  expect(Schema.is(PointRevision)(revisionOf({}))).toBe(true);
});

it('refuses a journal decision effective after its recording (spec/points/journal.md, "Revisions bind a key, a recorded rule and a reconciling decision")', () => {
  expect(Schema.is(PointRevision)(revisionOf({ decision: decision("2026-12-02T00:00:00.001Z") }))).toBe(false);
});
