import { describe, expect, it } from "vitest";
import { capFor } from "../src/projections/projectView.ts";
describe("negative cycle cap", () => {
  it("a negative cap reads as zero", () => {
    const terms = { monthlyCapMinor: -5n, cycleCaps: [{ cycleId: "2026-01", monthlyCapMinor: -1n }, { cycleId: "2026-02", monthlyCapMinor: 9n }] } as never;
    expect(capFor(terms, "2026-01")).toBe(0n);
    expect(capFor(terms, "2026-03")).toBe(0n);
    expect(capFor(terms, "2026-02")).toBe(9n);
  });
});
