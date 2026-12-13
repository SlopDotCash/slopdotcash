import { Schema } from "effect";
import { expect, it } from "vitest";
import { Award } from "../src/kernels/records/records.schema.ts";

const awardWith = (sourceId: string, workUnitId: string) => ({
  key: "a".repeat(64),
  actor: { id: "U_42", login: "demo-42" },
  projectId: "slopdotcash",
  category: "merged-pull-request",
  amount: 30,
  occurredAt: "2026-12-01T00:00:00.000Z",
  sourceId,
  sourceUrl: "https://github.com/SlopDotCash/slopdotcash/pull/42",
  workUnitId,
  provisional: false,
});

it('reads a journal award naming its source and work unit (spec/points/journal.md, "Revisions bind a key, a recorded rule and a reconciling decision")', () => {
  expect(Schema.is(Award)(awardWith("PR_42", "wu_42"))).toBe(true);
});

it('refuses a journal award naming no source or no work unit (spec/points/journal.md, "Revisions bind a key, a recorded rule and a reconciling decision")', () => {
  for (const [sourceId, workUnitId] of [["", "wu_42"], ["   ", "wu_42"], ["\u200b", "wu_42"], ["\u2060", "wu_42"], ["\u0000", "wu_42"], ["PR_42", ""], ["PR_42", " \t"], ["PR_42", "\u200b"], ["PR_42", "\u2060"], ["PR_42", "\u0000"]]) {
    expect(Schema.is(Award)(awardWith(sourceId, workUnitId))).toBe(false);
  }
});
