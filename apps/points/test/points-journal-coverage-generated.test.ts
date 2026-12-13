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

it('reads a journal whose coverage ends by its generation (spec/points/journal.md, "Revisions bind a key, a recorded rule and a reconciling decision")', () => {
  const coverage = [{ repository: "elizaOS/eliza", from: "2026-12-01T00:00:00.000Z", to: "2026-12-03T00:00:00.000Z", digest }];
  expect(Schema.is(PointsJournal)(journalOf({ coverage }))).toBe(true);
});

it('refuses a journal whose coverage ends after its generation (spec/points/journal.md, "Revisions bind a key, a recorded rule and a reconciling decision")', () => {
  const coverage = [{ repository: "elizaOS/eliza", from: "2026-12-01T00:00:00.000Z", to: "2026-12-03T00:00:00.001Z", digest }];
  expect(Schema.is(PointsJournal)(journalOf({ coverage }))).toBe(false);
});
