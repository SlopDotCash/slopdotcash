// spec/frontend/presentation.md, "A row's age reads as now, minutes or hours for a day and then as its date"
import { describe, expect, it } from "vitest";
import { formatDateTime, formatNoticeAge } from "../src/app/format.ts";

describe("stored instant recording spelling", () => {
  it("formats a padded instant the same as an ordinary one", () => {
    expect(formatDateTime(" 2026-12-22T10:09:00Z ")).toBe(formatDateTime("2026-12-22T10:09:00Z"));
    expect(formatDateTime("2026-12-22T10:09:00Z")).toContain("2026");
    expect(formatDateTime(" 2026-12-22 ")).toBe(formatDateTime("2026-12-22"));
    expect(formatDateTime(" 2026-02-30T10:09:00Z ")).toBe("—");
    expect(formatDateTime(" not-a-date ")).toBe("—");
    const nowMs = Date.UTC(2026, 11, 22);
    expect(formatNoticeAge({ unit: "AgeDate", count: 2 } as never, " 2026-12-20T10:09:00Z ", nowMs)).toEqual(
      formatNoticeAge({ unit: "AgeDate", count: 2 } as never, "2026-12-20T10:09:00Z", nowMs),
    );
  });
});
