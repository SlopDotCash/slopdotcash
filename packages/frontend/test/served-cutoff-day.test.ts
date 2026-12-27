// spec/settlement/monthly.md, "The owner may finalize early; the coordinator freezes at the cutoff unless the default is off"
import { describe, expect, it } from "vitest";
import { shownCutoffMs } from "../src/screens/cycles/stages.ts";

const shown = (servedCutoffAt: string | null) =>
  shownCutoffMs({ period: "2026-12", servedCutoffAt } as Parameters<typeof shownCutoffMs>[0]);

describe("served cutoff day", () => {
  it("shows a served cutoff on a day that exists, leap day included", () => {
    expect(shown("2026-12-10T00:00:00.000Z")).toBe(Date.parse("2026-12-10T00:00:00.000Z"));
    expect(shown("2024-02-29T00:00:00.000Z")).toBe(Date.parse("2024-02-29T00:00:00.000Z"));
  });

  it("falls back to the calendar cutoff for a served day that does not exist", () => {
    const calendar = shown(null);
    expect(calendar).toBeDefined();
    for (const iso of ["2027-02-30T00:00:00.000Z", "2027-04-31T00:00:00.000Z", "2027-02-29T00:00:00.000Z"]) {
      expect(shown(iso)).toBe(calendar);
    }
  });
});
