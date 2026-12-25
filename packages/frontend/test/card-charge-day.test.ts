// spec/slopbot/cardPages.md, "Settings shows the saved card, its charges and one refund, and warns before a removal that would lock the person out"
import { describe, expect, it } from "vitest";
import { utc } from "../src/screens/cards/text.ts";

describe("card charge day", () => {
  it("shows a charge time on a day that exists, leap day included", () => {
    expect(utc("2026-12-10T00:00:00.000Z")).toBe("Dec 10, 2026, 12:00 AM UTC");
    expect(utc("2024-02-29T00:00:00.000Z")).toBe("Feb 29, 2024, 12:00 AM UTC");
  });

  it("does not roll a charge time on a day that does not exist into the next month", () => {
    for (const iso of ["2027-02-30T00:00:00.000Z", "2027-04-31T12:00:00.000Z", "2027-02-29T00:00:00.000Z", "2026-01-01T24:00:00.000Z"]) {
      expect(utc(iso)).toBe(iso);
    }
    expect(utc("not-a-date")).toBe("not-a-date");
  });
});
