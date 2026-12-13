import { Schema } from "effect";
import { expect, it } from "vitest";
import { Decision } from "../src/kernels/records/records.schema.ts";

const decisionWithReason = (reason: string) => ({
  sourceId: "PR_42",
  effectiveAt: "2026-12-01T00:00:00.000Z",
  reason,
  delta: 30,
});

it('reads a journal decision naming its reason (spec/points/journal.md, "Revisions bind a key, a recorded rule and a reconciling decision")', () => {
  expect(Schema.is(Decision)(decisionWithReason("reassessed after review"))).toBe(true);
});

it('refuses a journal decision whose reason is only invisible characters (spec/points/journal.md, "Revisions bind a key, a recorded rule and a reconciling decision")', () => {
  for (const reason of ["", "   ", "\u200b", "\u2060\ufeff", "\u00ad\u061c", "\u202e\u2066", "\u0000", "\u000e", "\u007f", "\u0085", "\u034f", "\ufe0f", "\u{e0100}"]) {
    expect(Schema.is(Decision)(decisionWithReason(reason))).toBe(false);
  }
});
