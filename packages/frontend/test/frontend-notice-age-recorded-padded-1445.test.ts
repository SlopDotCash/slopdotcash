// spec/frontend/presentation.md, "A row's age reads as now, minutes or hours for a day and then as its date"
import { describe, expect, it } from "vitest";
import { formatNoticeAge } from "../src/app/format.ts";
const ageOf = (unit: string, count: number, at = "2026-12-01T00:00:00Z") =>
  formatNoticeAge({ unit, count } as unknown as Parameters<typeof formatNoticeAge>[0], at, Date.parse("2026-12-02T00:00:00Z"));
describe("notice age recording spelling", () => {
  it("reads a padded age the same as an ordinary one", () => {
    expect(ageOf(" Age Minutes ", 5)).toEqual({ short: "5m", long: "5 minutes ago" });
    expect(ageOf("AGE_HOURS", 1)).toEqual({ short: "1h", long: "1 hour ago" });
    expect(ageOf(" age-now ", 0)).toEqual({ short: "now", long: "just now" });
    expect(ageOf(" Age Date ", 0, " 2026-12-01T00:00:00Z ")).toEqual(ageOf("AgeDate", 0));
    expect(ageOf("mystery", 5)).toEqual({ short: "—", long: "—" });
  });
  it("still reads an ordinary age as before", () => {
    expect(ageOf("AgeMinutes", 5)).toEqual({ short: "5m", long: "5 minutes ago" });
    expect(ageOf("AgeHours", 2)).toEqual({ short: "2h", long: "2 hours ago" });
    expect(ageOf("AgeNow", 0)).toEqual({ short: "now", long: "just now" });
    expect(ageOf("AgeDate", 0, "not-a-date")).toEqual({ short: "—", long: "—" });
  });
});
