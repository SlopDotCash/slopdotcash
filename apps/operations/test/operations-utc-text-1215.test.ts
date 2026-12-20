// spec/operations/notifications.md, "A failed or overdue case notice escalates once to a backup with current access"
import { describe, expect, it } from "vitest";
import { utcText } from "../src/notify/utc.ts";

describe("utcText", () => {
  it("formats a whole millisecond instant", () => {
    expect(utcText(0)).toBe("Thu, 01 Jan 1970 00:00:00 GMT");
  });

  it("refuses an unreadable instant instead of naming Invalid Date", () => {
    for (const millis of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 1.5, 8_640_000_000_000_001]) {
      expect(() => utcText(millis)).toThrow(RangeError);
    }
  });
});
