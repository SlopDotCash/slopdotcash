// spec/frontend/presentation.md, "A row's age reads as now, minutes or hours for a day and then as its date"
import { describe, expect, it } from "vitest";
import { formatDateTime, formatNoticeAge } from "../src/app/format.ts";

describe("stored instant recording spelling", () => {
  it("shows a padded instant the same as an ordinary one", () => {
    expect(formatDateTime(" 2026-12-22T12:00:00Z ")).toBe(formatDateTime("2026-12-22T12:00:00Z"));
    expect(formatDateTime("2026-12-22T12:00:00Z")).toContain("2026");
    expect(formatDateTime(" 2026-12-22 ")).toBe(formatDateTime("2026-12-22"));
  });

  it("shows a padded notice age date the same as an ordinary one", () => {
    const nowMs = Date.parse("2026-12-22T12:00:00Z");
    expect(formatNoticeAge({ unit: " AgeDate " } as never, " 2026-12-20T12:00:00Z ", nowMs)).toEqual(
      formatNoticeAge({ unit: "AgeDate" } as never, "2026-12-20T12:00:00Z", nowMs),
    );
    expect(formatDateTime(" not-a-date ")).toBe("—");
  });
});
