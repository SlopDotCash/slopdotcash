// spec/frontend/presentation.md, "A row's age reads as now, minutes or hours for a day and then as its date"
import { describe, expect, it } from "vitest";
import { formatDateTime, formatNoticeAge } from "../src/app/format.ts";

describe("stored instant or age count recorded padded or unusable", () => {
  it("reads a padded instant and dashes a blank one", () => {
    expect(formatDateTime(" 2026-12-21T00:00:00Z ")).toContain("2026");
    expect(formatDateTime("  ")).toBe("—");
    const nowMs = Date.parse("2026-12-21T12:00:00.000Z");
    expect(formatNoticeAge({ unit: "AgeDate", count: 0 }, " 2026-12-20T00:00:00Z ", nowMs).short).toContain("20");
  });

  it("dashes an unusable count and truncates a fractional one", () => {
    const nowMs = Date.parse("2026-12-21T12:00:00.000Z");
    expect(formatNoticeAge({ unit: "AgeMinutes", count: Number.NaN }, "", nowMs)).toEqual({ short: "—", long: "—" });
    expect(formatNoticeAge({ unit: "AgeHours", count: -2 }, "", nowMs)).toEqual({ short: "—", long: "—" });
    expect(formatNoticeAge({ unit: "AgeMinutes", count: 1.9 }, "", nowMs)).toEqual({ short: "1m", long: "1 minute ago" });
  });
});
