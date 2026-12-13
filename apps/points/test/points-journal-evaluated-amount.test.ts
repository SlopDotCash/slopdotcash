import { Schema } from "effect";
import { expect, it } from "vitest";
import { Award } from "../src/kernels/records/records.schema.ts";

const awardWithAmount = (category: string, amount: number) => ({
  key: "a".repeat(64),
  actor: { id: "U_42", login: "demo-42" },
  projectId: "slopdotcash",
  category,
  amount,
  occurredAt: "2026-12-01T00:00:00.000Z",
  sourceId: "PR_42",
  sourceUrl: "https://github.com/SlopDotCash/slopdotcash/pull/42",
  workUnitId: "work-42",
  provisional: false,
});

it('reads an evaluated award amount in assessed steps (spec/points/journal.md, "Revisions bind a key, a recorded rule and a reconciling decision")', () => {
  expect(Schema.is(Award)(awardWithAmount("evaluated-contribution", 0))).toBe(true);
  expect(Schema.is(Award)(awardWithAmount("evaluated-contribution", 30))).toBe(true);
  expect(Schema.is(Award)(awardWithAmount("evaluated-contribution", 240))).toBe(true);
  expect(Schema.is(Award)(awardWithAmount("merged-pull-request", 45))).toBe(true);
});

it('refuses an evaluated award amount off the assessed steps (spec/points/journal.md, "Revisions bind a key, a recorded rule and a reconciling decision")', () => {
  expect(Schema.is(Award)(awardWithAmount("evaluated-contribution", 45))).toBe(false);
  expect(Schema.is(Award)(awardWithAmount("evaluated-contribution", 270))).toBe(false);
  expect(Schema.is(Award)(awardWithAmount("evaluated-contribution", -30))).toBe(false);
});
