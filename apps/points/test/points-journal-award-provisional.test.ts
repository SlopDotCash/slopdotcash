import { Schema } from "effect";
import { expect, it } from "vitest";
import { Award } from "../src/kernels/records/records.schema.ts";

const digest = "a".repeat(64);
const awardOf = (category: string, provisional = false) => ({
  key: digest,
  actor: { id: "1234", login: "octocat" },
  projectId: "eliza",
  category,
  amount: 30,
  occurredAt: "2026-12-01T00:00:00.000Z",
  sourceId: "PR_42",
  sourceUrl: "https://github.com/elizaOS/eliza/pull/42",
  workUnitId: "wu_42",
  provisional,
});

it('reads a journal award whose provisional flag fits its category (spec/points/journal.md, "Revisions bind a key, a recorded rule and a reconciling decision")', () => {
  expect(Schema.is(Award)(awardOf("merged-pull-request", true))).toBe(true);
  expect(Schema.is(Award)(awardOf("slopbot-penalty"))).toBe(true);
  expect(Schema.is(Award)(awardOf("payout-received"))).toBe(true);
  expect(Schema.is(Award)(awardOf("trace-doubling"))).toBe(true);
});

it('refuses a provisional penalty, payout or doubling award (spec/points/journal.md, "Revisions bind a key, a recorded rule and a reconciling decision")', () => {
  expect(Schema.is(Award)(awardOf("slopbot-penalty", true))).toBe(false);
  expect(Schema.is(Award)(awardOf("payout-received", true))).toBe(false);
  expect(Schema.is(Award)(awardOf("trace-doubling", true))).toBe(false);
});
