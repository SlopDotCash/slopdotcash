// spec/frontend/presentation.md, "A row's age reads as now, minutes or hours for a day and then as its date"
import { describe, expect, it } from "vitest";
import { formatDateTime, formatNoticeAge } from "../src/app/format.ts";

describe("stored instant recording spelling", () => {
  it("formats a padded instant the same as an ordinary one", () => {
    expect(formatDateTime(" 2026-12-22T01:02:03Z ")).toBe(formatDateTime("2026-12-22T01:02:03Z"));
    expect(formatDateTime("2026-12-22T01:02:03Z")).toContain("UTC");
    expect(formatDateTime("2026-12-22T01:02:03z")).toBe(formatDateTime("2026-12-22T01:02:03Z"));
    expect(formatDateTime(" 2026-13-22T01:02:03Z ")).toBe("—");
    expect(formatDateTime("   ")).toBe("—");
  });

  it("dates a padded notice the same as an ordinary one", () => {
    const now = Date.parse("2026-12-22T12:00:00Z");
    expect(formatNoticeAge({ unit: "AgeDate", count: 0 } as never, " 2026-12-20T01:02:03Z ", now))
      .toEqual(formatNoticeAge({ unit: "AgeDate", count: 0 } as never, "2026-12-20T01:02:03Z", now));
  });
});
