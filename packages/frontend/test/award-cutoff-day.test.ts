// spec/settlement/monthly.md, "The owner may finalize early; the coordinator freezes at the cutoff unless the default is off"
import { describe, expect, it } from "vitest";
import { secondsOf } from "../src/screens/funding/awards/month.ts";

describe("award cutoff day", () => {
  it("reads an ordinary or leap-day instant as its seconds", () => {
    expect(secondsOf("2026-12-01T00:00:00.000Z")).toBe(Date.parse("2026-12-01T00:00:00.000Z") / 1000);
    expect(secondsOf("2024-02-29T00:00:00.000Z")).toBe(Date.parse("2024-02-29T00:00:00.000Z") / 1000);
  });

  it("reads an instant on a day that does not exist as no instant", () => {
    for (const iso of ["2027-02-30T00:00:00.000Z", "2027-04-31T12:00:00.000Z", "2027-02-29T00:00:00.000Z", "not-a-date", null]) {
      expect(secondsOf(iso)).toBe(0);
    }
  });
});
