// spec/frontend/presentation.md, "A row's age reads as now, minutes or hours for a day and then as its date"
import { describe, expect, it } from "vitest";
import { formatNoticeAge } from "../src/app/format.ts";

describe("notice age date", () => {
  it(`an unreadable stored date reads as a dash instead of throwing (spec/frontend/presentation.md, "A row's age reads as now, minutes or hours for a day and then as its date")`, () => {
    const nowMs = Date.parse("2026-12-12T12:00:00.000Z");
    expect(formatNoticeAge({ unit: "AgeDate", count: 0 }, "not-a-date", nowMs)).toEqual({ short: "—", long: "—" });
    expect(formatNoticeAge({ unit: "AgeDate", count: 0 }, "2026-02-30T00:00:00.000Z", nowMs)).toEqual({ short: "—", long: "—" });
  });
});
