// spec/operations/notifications.md, "A failed or overdue case notice escalates once to a backup with current access"
import { describe, expect, it } from "vitest";
import { utcText } from "../src/notify/utc.ts";

describe("utcText", () => {
  it("formats a valid instant as UTC text", () => {
    expect(utcText(0)).toBe("Thu, 01 Jan 1970 00:00:00 GMT");
  });

  it("throws instead of returning Invalid Date for an unreadable instant", () => {
    expect(() => utcText(Number.NaN)).toThrow(RangeError);
    expect(() => utcText(Number.POSITIVE_INFINITY)).toThrow(RangeError);
    expect(() => utcText(8.64e15 + 1)).toThrow(RangeError);
  });
});
