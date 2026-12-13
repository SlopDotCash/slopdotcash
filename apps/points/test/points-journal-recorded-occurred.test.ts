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

it('reads a journal revision recorded no earlier than its award occurred (spec/points/journal.md, "Revisions bind a key, a recorded rule and a reconciling decision")', () => {
  expect(Schema.is(PointRevision)(revisionOf({}))).toBe(true);
  expect(Schema.is(PointRevision)(revisionOf({ recordedAt: "2026-12-01T00:00:00.000Z" }))).toBe(true);
});

it('refuses a journal revision recorded before its award occurred (spec/points/journal.md, "Revisions bind a key, a recorded rule and a reconciling decision")', () => {
  expect(Schema.is(PointRevision)(revisionOf({ recordedAt: "2026-11-30T23:59:59.999Z" }))).toBe(false);
});

it('refuses a journal revision timestamp spelled with an offset (spec/points/journal.md, "Revisions bind a key, a recorded rule and a reconciling decision")', () => {
  expect(Schema.is(PointRevision)(revisionOf({ recordedAt: "2026-12-02T07:00:00.000+07:00" }))).toBe(false);
  expect(Schema.is(PointRevision)(revisionOf({ award: { ...revisionOf({}).award, occurredAt: "2026-12-01T07:00:00.000+07:00" } }))).toBe(false);
});
