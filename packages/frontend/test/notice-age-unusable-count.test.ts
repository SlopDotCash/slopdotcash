import { describe, expect, it } from "vitest";
import { formatNoticeAge } from "../src/app/format.ts";

describe("formatNoticeAge", () => {
  it("an unusable minute or hour count reads as now instead of NaNm or a negative age", () => {
    const nowMs = Date.parse("2026-12-19T00:00:00.000Z");
    for (const unit of ["AgeMinutes", "AgeHours"] as const) {
      for (const count of [Number.NaN, Number.POSITIVE_INFINITY, -5, 0]) {
        expect(formatNoticeAge({ unit, count }, "", nowMs)).toEqual({ short: "now", long: "just now" });
      }
    }
    expect(formatNoticeAge({ unit: "AgeMinutes", count: 1.9 }, "", nowMs)).toEqual({ short: "1m", long: "1 minute ago" });
    expect(formatNoticeAge({ unit: "AgeHours", count: 3 }, "", nowMs)).toEqual({ short: "3h", long: "3 hours ago" });
  });
});
