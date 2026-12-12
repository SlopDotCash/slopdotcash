// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { mergeFigures } from "../src/release/record/receipts.ts";

const citation = 'spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"';

describe(`merge figures (${citation})`, () => {
  it("a blank or repeated repository is not a published figure", () => {
    const figures = mergeFigures([
      { repository: "", mergedOutsideLast30Days: 3, medianHoursToMerge: 4 },
      { repository: "   ", mergedOutsideLast30Days: 2, medianHoursToMerge: 4 },
      { repository: "a/b", mergedOutsideLast30Days: 5, medianHoursToMerge: 10 },
      { repository: "a/b", mergedOutsideLast30Days: 9, medianHoursToMerge: 1 },
    ], "2026-12-12T00:00:00.000Z");
    expect(figures?.repositories).toEqual([
      { repository: "a/b", mergedOutside: 5, medianHours: 10 },
    ]);
  });

  it("only blank repositories publish no figures, ordinary figures still publish", () => {
    expect(mergeFigures([
      { repository: "", mergedOutsideLast30Days: 1, medianHoursToMerge: 1 },
    ], "2026-12-12T00:00:00.000Z")).toBeNull();
    const figures = mergeFigures([
      { repository: "a/b", mergedOutsideLast30Days: 3, medianHoursToMerge: 12.34 },
    ], "2026-12-12T00:00:00.000Z");
    expect(figures?.repositories).toEqual([{ repository: "a/b", mergedOutside: 3, medianHours: 12.3 }]);
  });
});
