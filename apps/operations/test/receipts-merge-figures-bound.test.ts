// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { mergeFigures } from "../src/release/record/receipts.ts";

const citation = 'spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"';

describe(`merge figures (${citation})`, () => {
  it("a non-finite median or a negative merged count is not a published figure", () => {
    const figures = mergeFigures([
      { repository: "a/b", mergedOutsideLast30Days: 3, medianHoursToMerge: Number.NaN },
      { repository: "c/d", mergedOutsideLast30Days: -2, medianHoursToMerge: -5 },
      { repository: "e/f", mergedOutsideLast30Days: 2, medianHoursToMerge: Number.POSITIVE_INFINITY },
      { repository: "g/h", mergedOutsideLast30Days: 4, medianHoursToMerge: 1e308 },
    ], "2026-12-12T00:00:00.000Z");
    expect(figures?.repositories).toEqual([
      { repository: "a/b", mergedOutside: 3, medianHours: null },
      { repository: "c/d", mergedOutside: 0, medianHours: null },
      { repository: "e/f", mergedOutside: 2, medianHours: null },
      { repository: "g/h", mergedOutside: 4, medianHours: null },
    ]);
  });

  it("ordinary figures still publish", () => {
    const figures = mergeFigures([
      { repository: "a/b", mergedOutsideLast30Days: 3, medianHoursToMerge: 12.34 },
    ], "2026-12-12T00:00:00.000Z");
    expect(figures?.repositories).toEqual([{ repository: "a/b", mergedOutside: 3, medianHours: 12.3 }]);
  });
});
