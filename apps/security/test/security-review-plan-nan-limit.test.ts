// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { fittedAliasCount, spanStarts } from "../src/scanner/review/plan.ts";

describe("review plan limits", () => {
  it("a NaN limit fits no aliases and starts a span per item", () => {
    expect(fittedAliasCount(0, [0, 10, 20], Number.NaN)).toBe(0);
    expect(spanStarts([0, 100, 200], [false, false], 0, Number.NaN, 10)).toEqual([0, 1]);
    expect(spanStarts([0, 1, 2, 3], [false, false, false], 0, 1000, Number.NaN)).toEqual([0, 1, 2]);
  });

  it("finite limits still fit and span as before", () => {
    expect(fittedAliasCount(0, [0, 10, 20], 15)).toBe(1);
    expect(fittedAliasCount(0, [0, 10, 20], Number.POSITIVE_INFINITY)).toBe(2);
    expect(spanStarts([0, 100, 200], [false, false], 0, 150, 10)).toEqual([0, 1]);
    expect(spanStarts([0, 100, 200], [false, false], 0, 250, 10)).toEqual([0, 0]);
  });
});
