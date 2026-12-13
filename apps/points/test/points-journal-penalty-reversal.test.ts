import { Schema } from "effect";
import { expect, it } from "vitest";
import { Penalty } from "../src/kernels/records/records.schema.ts";

const penaltyWith = (reversedAt: string | null, reversal: string | null) => ({
  category: "duplicate",
  debit: 5,
  reversedAt,
  reversal,
});

it('reads a journal penalty whose reversal time and reason agree (spec/points/journal.md, "Revisions bind a key, a recorded rule and a reconciling decision")', () => {
  expect(Schema.is(Penalty)(penaltyWith(null, null))).toBe(true);
  expect(Schema.is(Penalty)(penaltyWith("2026-12-02T00:00:00.000Z", "appeal_upheld"))).toBe(true);
  expect(Schema.is(Penalty)(penaltyWith("2026-12-02T00:00:00.000Z", "maintainer_reopen"))).toBe(true);
});

it('refuses a journal penalty naming only half a reversal (spec/points/journal.md, "Revisions bind a key, a recorded rule and a reconciling decision")', () => {
  expect(Schema.is(Penalty)(penaltyWith("2026-12-02T00:00:00.000Z", null))).toBe(false);
  expect(Schema.is(Penalty)(penaltyWith(null, "appeal_upheld"))).toBe(false);
});
