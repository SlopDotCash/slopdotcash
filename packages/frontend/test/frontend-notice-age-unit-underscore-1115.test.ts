import { describe, expect, it } from "vitest";
import { formatNoticeAge } from "../src/app/format.ts";

const age = (unit: string, count: number) => ({ unit, count }) as never;
const at = "2026-12-24T10:00:00.000Z";
const nowMs = Date.parse("2026-12-24T12:00:00.000Z");

describe("a notice age unit recorded with underscores or spaces", () => {
  it("still reads as its age", () => {
    expect(formatNoticeAge(age("age_minutes", 5), at, nowMs)).toEqual({ short: "5m", long: "5 minutes ago" });
    expect(formatNoticeAge(age("Age Minutes", 1), at, nowMs)).toEqual({ short: "1m", long: "1 minute ago" });
    expect(formatNoticeAge(age("age_hours", 2), at, nowMs)).toEqual({ short: "2h", long: "2 hours ago" });
    expect(formatNoticeAge(age("age_now", 0), at, nowMs)).toEqual({ short: "now", long: "just now" });
    expect(formatNoticeAge(age("AgeMinutes", 5), at, nowMs)).toEqual({ short: "5m", long: "5 minutes ago" });
  });
  it("still reads an unknown unit as a dash", () => {
    expect(formatNoticeAge(age("age_weeks", 3), at, nowMs)).toEqual({ short: "—", long: "—" });
  });
});
