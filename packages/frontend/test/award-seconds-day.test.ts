// spec/frontend/projections.md, "Award, funding and settlement status are independent facts"
import { describe, expect, it } from "vitest";
import { secondsOf } from "../src/screens/funding/awards/month.ts";

describe("award seconds day", () => {
  it("reads seconds for a cutoff on a day that exists, leap day included", () => {
    expect(secondsOf("2027-01-10T00:00:00.000Z")).toBe(Date.parse("2027-01-10T00:00:00.000Z") / 1000);
    expect(secondsOf("2024-02-29T00:00:00.000Z")).toBe(Date.parse("2024-02-29T00:00:00.000Z") / 1000);
    expect(secondsOf(null)).toBe(0);
  });

  it("reads no seconds for a cutoff on a day that does not exist", () => {
    for (const iso of ["2027-02-30T00:00:00.000Z", "2027-04-31T00:00:00.000Z", "2027-02-29T00:00:00.000Z"]) expect(secondsOf(iso)).toBe(0);
  });
});
