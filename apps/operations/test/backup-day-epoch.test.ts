// spec/operations/backup.md, "One cycle copies an ordered verified prefix and completes one manifest"
import { describe, expect, it } from "vitest";
import { dayNumber, dayOfIso, dayText } from "../src/backup/days.ts";

describe("backup day epoch", () => {
  it("the epoch day round-trips like every other day", () => {
    expect(dayText(0)).toBe("1970-01-01");
    expect(dayNumber("1970-01-01")).toBe(0);
    expect(dayOfIso("1970-01-01T00:00:00Z")).toBe(0);
    expect(dayOfIso("1970-01-01T12:00:00.000Z")).toBe(0);
  });

  it("days before the epoch stay refused", () => {
    expect(dayNumber("1969-12-31")).toBeUndefined();
  });
});
