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

const decisionOf = (delta: number) => ({ sourceId: "PR_42", effectiveAt: "2026-12-02T00:00:00.000Z", reason: "reassessed", delta });

it('reads a journal decision whose delta reconciles the amount change (spec/points/journal.md, "Revisions bind a key, a recorded rule and a reconciling decision")', () => {
  const second = revisionOf({ id: "b".repeat(64), previous: digest, award: { ...revisionOf({}).award, amount: 45 }, decision: decisionOf(15) });
  expect(Schema.is(PointsJournal)(journalOf([revisionOf({}), second]))).toBe(true);
});

it('refuses a journal decision whose delta does not reconcile the amount change (spec/points/journal.md, "Revisions bind a key, a recorded rule and a reconciling decision")', () => {
  const second = revisionOf({ id: "b".repeat(64), previous: digest, award: { ...revisionOf({}).award, amount: 45 }, decision: decisionOf(45) });
  expect(Schema.is(PointsJournal)(journalOf([revisionOf({}), second]))).toBe(false);
});
