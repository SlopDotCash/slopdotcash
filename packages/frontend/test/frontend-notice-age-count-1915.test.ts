// spec/frontend/presentation.md, "A row's age reads as now, minutes or hours for a day and then as its date"
import { describe, expect, it } from "vitest";
import { formatNoticeAge } from "../src/app/format.ts";

describe("formatNoticeAge", () => {
  it("reads an impossible count as a dash instead of printing it", () => {
    const nowMs = Date.parse("2026-12-19T12:00:00.000Z");
    for (const count of [Number.NaN, Number.POSITIVE_INFINITY, -1, 1.5]) {
      expect(formatNoticeAge({ unit: "AgeMinutes", count }, "2026-12-19T11:00:00.000Z", nowMs)).toEqual({ short: "—", long: "—" });
      expect(formatNoticeAge({ unit: "AgeHours", count }, "2026-12-19T11:00:00.000Z", nowMs)).toEqual({ short: "—", long: "—" });
    }
    expect(formatNoticeAge({ unit: "AgeMinutes", count: 1 }, "2026-12-19T11:59:00.000Z", nowMs)).toEqual({ short: "1m", long: "1 minute ago" });
    expect(formatNoticeAge({ unit: "AgeHours", count: 2 }, "2026-12-19T10:00:00.000Z", nowMs)).toEqual({ short: "2h", long: "2 hours ago" });
  });
});
