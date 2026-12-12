import { describe, expect, it } from "vitest";
import { dayNumber, dayOfIso, dayText } from "../src/backup/days.ts";

describe("backup day numbers", () => {
  it("round-trips the epoch day", () => {
    expect(dayText(0)).toBe("1970-01-01");
    expect(dayNumber("1970-01-01")).toBe(0);
    expect(dayOfIso("1970-01-01T00:00:00.000Z")).toBe(0);
    expect(dayNumber("1969-12-31")).toBeUndefined();
  });
});
