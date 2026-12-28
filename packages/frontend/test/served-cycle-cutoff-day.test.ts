// spec/settlement/monthly.md, "The owner may finalize early; the coordinator freezes at the cutoff unless the default is off"
import { describe, expect, it } from "vitest";
import { parsePeriod } from "@repo/settlement/kernels/calendar";
import { ownerCutoffMs, shownCutoffMs } from "../src/screens/cycles/stages.ts";

describe("served cycle cutoff day", () => {
  const period = parsePeriod("2027-03");
  const calendar = period === undefined ? undefined : ownerCutoffMs(period);

  it("uses a served cutoff on a day that exists, leap day included", () => {
    expect(period).not.toBeUndefined();
    expect(shownCutoffMs({ period: period!, servedCutoffAt: "2026-12-10T00:00:00.000Z" })).toBe(Date.parse("2026-12-10T00:00:00.000Z"));
    expect(shownCutoffMs({ period: period!, servedCutoffAt: "2024-02-29T00:00:00.000Z" })).toBe(Date.parse("2024-02-29T00:00:00.000Z"));
  });

  it("falls back to the calendar cutoff for a served cutoff on a day that does not exist", () => {
    expect(period).not.toBeUndefined();
    for (const servedCutoffAt of ["2027-02-30T00:00:00.000Z", "2027-04-31T12:00:00.000Z", "2027-02-29T00:00:00.000Z", "2027-02-30"]) {
      expect(shownCutoffMs({ period: period!, servedCutoffAt })).toBe(calendar);
    }
    expect(shownCutoffMs({ period: period!, servedCutoffAt: null })).toBe(calendar);
    expect(shownCutoffMs({ period: period!, servedCutoffAt: "not-a-date" })).toBe(calendar);
  });
});
