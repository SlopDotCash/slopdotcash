import { describe, expect, it } from "vitest";
import { utcText } from "../src/notify/utc.ts";
describe("invalid utc text", () => {
  it("an unreadable utc instant does not read as Invalid Date", () => {
    expect(() => utcText(Number.NaN)).toThrow(RangeError);
    expect(() => utcText(Number.POSITIVE_INFINITY)).toThrow(RangeError);
    expect(utcText(0)).toBe("Thu, 01 Jan 1970 00:00:00 GMT");
  });
});
