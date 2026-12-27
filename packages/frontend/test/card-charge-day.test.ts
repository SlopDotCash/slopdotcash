// spec/slopbot/cardPages.md, "Settings shows the saved card, its charges and one refund, and warns before a removal that would lock the person out"
import { describe, expect, it } from "vitest";
import { utc } from "../src/screens/cards/text.ts";

describe("card charge day", () => {
  it("names a charge time on a day that exists, leap day included", () => {
    expect(utc("2027-01-10T00:00:00.000Z")).toContain("Jan 10, 2027");
    expect(utc("2024-02-29T00:00:00.000Z")).toContain("Feb 29, 2024");
  });

  it("names no rolled-over date for a charge time on a day that does not exist", () => {
    for (const iso of ["2027-02-30T00:00:00.000Z", "2027-04-31T00:00:00.000Z", "2027-02-29T00:00:00.000Z"]) expect(utc(iso)).toBe(iso);
  });
});
