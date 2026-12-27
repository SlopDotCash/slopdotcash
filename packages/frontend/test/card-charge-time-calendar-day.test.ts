// spec/slopbot/cardPages.md, "Settings shows the saved card, its charges and one refund, and warns before a removal that would lock the person out"
import { describe, expect, it } from "vitest";
import { utc } from "../src/screens/cards/text.ts";

describe("utc card charge time calendar day", () => {
  it.each(["2027-02-30T00:00:00.000Z", "2027-04-31T00:00:00.000Z", "2027-02-29T00:00:00.000Z"])(
    "falls back to the raw value for the nonexistent calendar day %j instead of rolling over",
    (value) => {
      expect(utc(value)).toBe(value);
    },
  );

  it("formats an ordinary stored instant and leap day 2024-02-29", () => {
    expect(utc("2027-03-02T00:00:00.000Z")).toBe("Mar 2, 2027, 12:00 AM UTC");
    expect(utc("2024-02-29T00:00:00.000Z")).toBe("Feb 29, 2024, 12:00 AM UTC");
  });
});
