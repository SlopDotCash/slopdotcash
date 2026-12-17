// spec/operations/backup.md, "Backups expire after thirty days and access-log entries after one year"
import { describe, expect, it } from "vitest";
import { dayNumber, dayOfIso, dayText } from "../src/backup/days.ts";

const citation = 'spec/operations/backup.md, "Backups expire after thirty days and access-log entries after one year"';

describe("backup epoch day", () => {
  it(`the epoch day names itself in both directions (${citation})`, () => {
    expect(dayText(0)).toBe("1970-01-01");
    expect(dayNumber("1970-01-01")).toBe(0);
    expect(dayOfIso("1970-01-01T00:00:00Z")).toBe(0);
    expect(dayOfIso("1970-01-01T00:00:00.000Z")).toBe(0);
    expect(dayOfIso("1970-01-01T00:00:00.001Z")).toBe(0);
  });

  it(`a day before the epoch still names no day (${citation})`, () => {
    expect(dayNumber("1969-12-31")).toBeUndefined();
    expect(dayOfIso("1969-12-31T23:59:59Z")).toBeUndefined();
    expect(dayNumber("2026-12-12")).toBe(dayOfIso("2026-12-12T00:00:00.000Z"));
  });
});
