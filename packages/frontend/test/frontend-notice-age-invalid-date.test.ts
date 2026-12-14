// spec/frontend/presentation.md, "A row's age reads as now, minutes or hours for a day and then as its date"
import { describe, expect, it } from "vitest";
import { formatNoticeAge } from "../src/app/format.ts";

describe("formatNoticeAge", () => {
  it("reads an old row as its date", () => {
    const at = "2026-12-01T00:00:00.000Z";
    const shown = formatNoticeAge({ unit: "AgeDate", count: 0 }, at, Date.parse("2026-12-14T00:00:00.000Z"));
    expect(shown.short).toContain("Dec");
    expect(shown.long).toContain("Dec");
  });

  it("does not throw on an unreadable date", () => {
    expect(formatNoticeAge({ unit: "AgeDate", count: 0 }, "not-a-date", Date.now())).toEqual({ short: "—", long: "—" });
    expect(formatNoticeAge({ unit: "AgeDate", count: 0 }, "2026-12-01T00:00:00.000Z", Number.NaN)).toEqual({ short: "—", long: "—" });
  });
});
