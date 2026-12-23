// spec/frontend/projections.md, "Monthly and lifetime standings sum the same accepted-work history"
import { describe, expect, it } from "vitest";
import { capFor } from "../src/projections/projectView.ts";
const terms = (cycleId: string) => ({ monthlyCapMinor: 100n, cycleCaps: [{ cycleId, monthlyCapMinor: 250n }] }) as never;
describe("cycle cap recorded padded", () => {
  it("still caps its cycle", () => {
    expect(capFor(terms("2026-12"), "2026-12")).toBe(250n);
    expect(capFor(terms(" 2026-12 "), "2026-12")).toBe(250n);
    expect(capFor(terms("2026-12"), " 2026-12 ")).toBe(250n);
    expect(capFor(terms("\t2026-12\n"), " 2026-12 ")).toBe(250n);
  });
  it("still falls back for a cycle with no cap of its own", () => {
    expect(capFor(terms(" 2026-12 "), "2026-11")).toBe(100n);
    expect(capFor(terms("2026-12"), "   ")).toBe(100n);
  });
});
