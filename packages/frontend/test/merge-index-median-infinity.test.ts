// spec/frontend/projections.md, "The merge line stays hidden until a repository is read, and a failed read shows its date"
import { describe, expect, it } from "vitest";
import { mergeIndexValid, type MergeIndex } from "../src/screens/projects/summary.ts";

const indexWithMedian = (medianHoursToMerge: number | null): MergeIndex =>
  new Map([
    [
      "slopdotcash",
      [
        {
          repository: "SlopDotCash/slopdotcash",
          observedAt: "2026-12-16T00:00:00.000Z",
          lastAttemptFailed: false,
          lastMergedAt: null,
          waitingOutside: 0,
          waitingCapped: false,
          mergedOutsideLast30Days: 0,
          medianHoursToMerge,
          openOutside: null,
          openOutsideCapped: false,
        },
      ],
    ],
  ]);

describe("merge index median validation", () => {
  it("accepts a finite non-negative median and no median", () => {
    expect(mergeIndexValid(indexWithMedian(null))).toBe(true);
    expect(mergeIndexValid(indexWithMedian(0))).toBe(true);
    expect(mergeIndexValid(indexWithMedian(47.5))).toBe(true);
  });

  it("refuses a median that is not a finite non-negative number of hours", () => {
    // A JSON number such as 1e999 parses to Infinity in JavaScript.
    expect(mergeIndexValid(indexWithMedian(Number.POSITIVE_INFINITY))).toBe(false);
    expect(mergeIndexValid(indexWithMedian(Number.NaN))).toBe(false);
    expect(mergeIndexValid(indexWithMedian(-1))).toBe(false);
  });
});
