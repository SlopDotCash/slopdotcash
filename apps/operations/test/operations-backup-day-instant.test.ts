// spec/operations/backup.md, "Backups expire after thirty days and access-log entries after one year"
import { describe, expect, it } from "vitest";
import { dayNumber, dayOfIso, dayText } from "../src/backup/days.ts";

const citation = 'spec/operations/backup.md, "Backups expire after thirty days and access-log entries after one year"';

describe("backup day of a stored instant", () => {
  it(`a stored instant that is not a real UTC instant names no day (${citation})`, () => {
    for (const iso of [
      "2026-02-30T00:00:00.000Z",
      "2026-04-31T00:00:00.000Z",
      "2026-12-12T24:00:00.000Z",
      "2026-12-12T23:59:60.000Z",
      "12/10/2026",
      "2026-12-12",
      "2026-12-12T01:00:00+14:00",
      "2026-12-12 00:00:00Z",
    ]) {
      expect(dayOfIso(iso)).toBeUndefined();
    }
  });

  it(`a canonical stored instant names its UTC day (${citation})`, () => {
    expect(dayOfIso("2026-12-12T00:00:00.000Z")).toBe(dayNumber("2026-12-12"));
    expect(dayOfIso("2026-12-12T23:59:59Z")).toBe(dayNumber("2026-12-12"));
    expect(dayOfIso("2024-02-29T12:00:00.000Z")).toBe(dayNumber("2024-02-29"));
  });

  it(`the epoch day round-trips and an invalid day names no date (${citation})`, () => {
    expect(dayText(0)).toBe("1970-01-01");
    expect(dayNumber("1970-01-01")).toBe(0);
    expect(dayOfIso("1970-01-01T00:00:00.000Z")).toBe(0);
    for (const day of [Number.NaN, Number.POSITIVE_INFINITY, 1.5, 100_000_000_000]) {
      expect(dayText(day)).toBe("");
    }
  });
});
