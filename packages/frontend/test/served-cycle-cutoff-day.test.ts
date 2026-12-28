// spec/settlement/monthly.md, "The owner may finalize early; the coordinator freezes at the cutoff unless the default is off"
import { parsePeriod } from "@repo/settlement/kernels/calendar";
import { describe, expect, it } from "vitest";
import { shownCutoffMs } from "../src/screens/cycles/stages.ts";

describe("served cycle cutoff day", () => {
  const period = parsePeriod("2027-02")!;
  const calendar = shownCutoffMs({ period, servedCutoffAt: null });

  it("uses a served cutoff on a day that exists, leap day included", () => {
    expect(shownCutoffMs({ period, servedCutoffAt: "2027-02-15T00:00:00.000Z" })).toBe(Date.parse("2027-02-15T00:00:00.000Z"));
    expect(shownCutoffMs({ period, servedCutoffAt: "2024-02-29T00:00:00.000Z" })).toBe(Date.parse("2024-02-29T00:00:00.000Z"));
  });

  it("falls back to the calendar cutoff for a served cutoff on a day that does not exist", () => {
    for (const servedCutoffAt of ["2027-02-30T00:00:00.000Z", "2027-04-31T12:00:00.000Z", "2027-02-29T00:00:00.000Z", "not-a-date"]) {
      expect(shownCutoffMs({ period, servedCutoffAt })).toBe(calendar);
    }
  });
});
