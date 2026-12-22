// spec/frontend/presentation.md, "A row's age reads as now, minutes or hours for a day and then as its date"
import { describe, expect, it } from "vitest";
import { formatDateTime, formatNoticeAge } from "../src/app/format.ts";

describe("date format recording spelling", () => {
  it("shows a padded date the same as an ordinary one", () => {
    expect(formatDateTime(" 2026-12-23T00:15:00Z ")).toBe(formatDateTime("2026-12-23T00:15:00Z"));
    expect(formatDateTime("2026-12-23T00:15:00Z")).toContain("2026");
    expect(formatNoticeAge({ unit: " AgeMinutes ", count: 1 } as never, "", 0)).toEqual({ short: "1m", long: "1 minute ago" });
    expect(formatNoticeAge({ unit: "agenow", count: 0 } as never, "", 0)).toEqual({ short: "now", long: "just now" });
  });

  it("still shows an ordinary date as before", () => {
    expect(formatDateTime("not-a-date")).toBe("—");
    expect(formatDateTime(" 2026-02-30T00:15:00Z ")).toBe("—");
    expect(formatNoticeAge({ unit: "AgeHours", count: 2 } as never, "", 0)).toEqual({ short: "2h", long: "2 hours ago" });
  });
});
