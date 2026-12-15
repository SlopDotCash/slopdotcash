// spec/frontend/presentation.md, "A row's age reads as now, minutes or hours for a day and then as its date"
import { describe, expect, it } from "vitest";
import { formatNoticeAge } from "../src/app/format.ts";

const at = "2026-12-10T04:28:00.000Z";
describe("notice age count", () => {
  it("shows no impossible minute or hour count", () => {
    expect(formatNoticeAge({ unit: "AgeMinutes", count: -5 }, at, 0).short).toBe("—");
    expect(formatNoticeAge({ unit: "AgeMinutes", count: 90 }, at, 0).short).toBe("—");
    expect(formatNoticeAge({ unit: "AgeHours", count: 1.5 }, at, 0).short).toBe("—");
    expect(formatNoticeAge({ unit: "AgeHours", count: 24 }, at, 0).short).toBe("—");
  });
  it("still reads a real age", () => {
    expect(formatNoticeAge({ unit: "AgeMinutes", count: 1 }, at, 0)).toEqual({ short: "1m", long: "1 minute ago" });
    expect(formatNoticeAge({ unit: "AgeHours", count: 23 }, at, 0).short).toBe("23h");
  });
});
