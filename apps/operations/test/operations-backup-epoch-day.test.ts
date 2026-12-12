// spec/operations/backup.md, "One cycle copies an ordered verified prefix and completes one manifest"
import { describe, expect, it } from "vitest";
import { dayNumber, dayOfIso, dayText } from "../src/backup/days.ts";

describe("backup day epoch boundary", () => {
  it("round-trips the epoch day through dayText and dayNumber", () => {
    expect(dayText(0)).toBe("1970-01-01");
    expect(dayNumber("1970-01-01")).toBe(0);
    expect(dayNumber(dayText(0))).toBe(0);
  });

  it("accepts an ISO timestamp exactly at the epoch", () => {
    expect(dayOfIso("1970-01-01T00:00:00.000Z")).toBe(0);
    expect(dayOfIso("1970-01-01T12:00:00.000Z")).toBe(0);
  });

  it("still refuses pre-epoch and invalid calendar days", () => {
    expect(dayNumber("1969-12-31")).toBeUndefined();
    expect(dayOfIso("1969-12-31T12:00:00.000Z")).toBeUndefined();
    expect(dayNumber("2026-02-30")).toBeUndefined();
  });
});
