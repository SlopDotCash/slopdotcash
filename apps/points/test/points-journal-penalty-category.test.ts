import { Schema } from "effect";
import { expect, it } from "vitest";
import { Penalty } from "../src/kernels/records/records.schema.ts";

const penaltyOf = (category: string) => ({ category, debit: 5, reversedAt: null, reversal: null });

it('reads a journal penalty in a published category (spec/points/journal.md, "Revisions bind a key, a recorded rule and a reconciling decision")', () => {
  for (const category of ["spam", "scam", "empty", "duplicate", "out_of_scope", "busywork", "missing_evidence", "gaming", "low_quality"]) {
    expect(Schema.is(Penalty)(penaltyOf(category))).toBe(true);
  }
});

it('refuses a journal penalty in no published category (spec/points/journal.md, "Revisions bind a key, a recorded rule and a reconciling decision")', () => {
  for (const category of ["none", "banana", "_", "___", "low-quality", "low_value", "SPAM", ""]) {
    expect(Schema.is(Penalty)(penaltyOf(category))).toBe(false);
  }
});
