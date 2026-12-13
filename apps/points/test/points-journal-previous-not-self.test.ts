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

it('reads a journal revision that follows another revision or none (spec/points/journal.md, "Revisions bind a key, a recorded rule and a reconciling decision")', () => {
  expect(Schema.is(PointRevision)(revisionOf({}))).toBe(true);
  expect(Schema.is(PointRevision)(revisionOf({ previous: "b".repeat(64) }))).toBe(true);
});

it('refuses a journal revision that follows itself (spec/points/journal.md, "Revisions bind a key, a recorded rule and a reconciling decision")', () => {
  expect(Schema.is(PointRevision)(revisionOf({ previous: digest }))).toBe(false);
});

const journalOf = (revisions: ReadonlyArray<Record<string, unknown>>) => ({
  schemaVersion: "1",
  ruleVersion: "slop-points-v1",
  generatedAt: "2026-12-03T00:00:00.000Z",
  coverage: [],
  revisions,
});

it('reads a journal whose revisions follow the latest revision of their key (spec/points/journal.md, "Revisions bind a key, a recorded rule and a reconciling decision")', () => {
  const first = revisionOf({});
  const second = revisionOf({ id: "b".repeat(64), previous: digest });
  expect(Schema.is(PointsJournal)(journalOf([first, second]))).toBe(true);
});

it('refuses a journal revision following no revision, another key, or a cycle (spec/points/journal.md, "Revisions bind a key, a recorded rule and a reconciling decision")', () => {
  const first = revisionOf({});
  const dangling = revisionOf({ id: "b".repeat(64), previous: "c".repeat(64) });
  const otherKey = revisionOf({ id: "b".repeat(64), previous: digest, award: { ...revisionOf({}).award, key: "d".repeat(64) } });
  const cycleA = revisionOf({ previous: "b".repeat(64) });
  const cycleB = revisionOf({ id: "b".repeat(64), previous: digest });
  expect(Schema.is(PointsJournal)(journalOf([dangling]))).toBe(false);
  expect(Schema.is(PointsJournal)(journalOf([first, otherKey]))).toBe(false);
  expect(Schema.is(PointsJournal)(journalOf([cycleA, cycleB]))).toBe(false);
});
