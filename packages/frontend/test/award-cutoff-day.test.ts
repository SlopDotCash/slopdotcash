// spec/settlement/monthly.md, "The owner may finalize early; the coordinator freezes at the cutoff unless the default is off"
import { describe, expect, it } from "vitest";
import { secondsOf } from "../src/screens/funding/awards/month.ts";

describe("award cutoff day", () => {
  it("reads a cutoff on a day that exists, leap day included", () => {
    expect(secondsOf("2026-12-10T00:00:00.000Z")).toBe(Math.floor(Date.parse("2026-12-10T00:00:00.000Z") / 1000));
    expect(secondsOf("2024-02-29T00:00:00.000Z")).toBe(Math.floor(Date.parse("2024-02-29T00:00:00.000Z") / 1000));
  });

  it("does not roll a cutoff on a day that does not exist into the next month", () => {
    for (const iso of ["2027-02-30T00:00:00.000Z", "2027-04-31T12:00:00.000Z", "2027-02-29T00:00:00.000Z", "2027-02-30"]) {
      expect(secondsOf(iso)).toBe(0);
    }
    expect(secondsOf(null)).toBe(0);
    expect(secondsOf("not-a-date")).toBe(0);
  });
});
