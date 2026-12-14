// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { fittedAliasCount, spanStarts } from "../src/scanner/review/plan.ts";

describe("review plan limits", () => {
  it("fits no alias and shares no span under a non-finite limit", () => {
    expect(fittedAliasCount(0, [0, 10, 20], 15)).toBe(1);
    expect(fittedAliasCount(0, [0, 10, 20], Number.NaN)).toBe(0);
    expect(fittedAliasCount(0, [0, 10, 20], Number.POSITIVE_INFINITY)).toBe(0);
    expect(fittedAliasCount(Number.NaN, [0, 10], 15)).toBe(0);
    expect(spanStarts([0, 1, 2, 3], [false, false, false], 0, 100, 3)).toEqual([0, 0, 0]);
    expect(spanStarts([0, 1, 2, 3], [false, false, false], 0, 100, Number.NaN)).toEqual([0, 1, 2]);
    expect(spanStarts([0, 1, 2, 3], [false, false, false], 0, Number.NaN, 3)).toEqual([0, 1, 2]);
  });
});
