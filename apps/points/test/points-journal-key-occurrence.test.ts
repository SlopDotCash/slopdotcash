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
const journalOf = (overrides: Record<string, unknown>) => ({
  schemaVersion: "1",
  ruleVersion: "slop-points-v1",
  generatedAt: "2026-12-03T00:00:00.000Z",
  coverage: [],
  revisions: [revisionOf({})],
  ...overrides,
});

const secondOf = (occurredAt: string) => {
  const first = revisionOf({});
  return { ...first, id: "b".repeat(64), previous: digest, recordedAt: "2026-12-02T01:00:00.000Z", award: { ...first.award, occurredAt } };
};

it('reads journal revisions of one key keeping its occurrence time (spec/points/journal.md, "History is append-only, chained and never moves an occurrence time")', () => {
  expect(Schema.is(PointsJournal)(journalOf({ revisions: [revisionOf({}), secondOf("2026-12-01T00:00:00.000Z")] }))).toBe(true);
});

it('refuses journal revisions of one key moving its occurrence time (spec/points/journal.md, "History is append-only, chained and never moves an occurrence time")', () => {
  expect(Schema.is(PointsJournal)(journalOf({ revisions: [revisionOf({}), secondOf("2026-11-30T00:00:00.000Z")] }))).toBe(false);
});
