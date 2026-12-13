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

it('reads journal revisions of one key recorded in order (spec/points/journal.md, "Revisions bind a key, a recorded rule and a reconciling decision")', () => {
  const second = revisionOf({ id: "b".repeat(64), previous: digest, recordedAt: "2026-12-02T00:00:00.000Z" });
  expect(Schema.is(PointsJournal)(journalOf([revisionOf({}), second]))).toBe(true);
});

it('refuses a journal revision recorded before the previous revision of its key (spec/points/journal.md, "Revisions bind a key, a recorded rule and a reconciling decision")', () => {
  const second = revisionOf({ id: "b".repeat(64), previous: digest, recordedAt: "2026-12-01T23:59:59.999Z" });
  expect(Schema.is(PointsJournal)(journalOf([revisionOf({}), second]))).toBe(false);
});
