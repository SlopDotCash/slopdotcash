// spec/frontend/projections.md, "Monthly and lifetime standings sum the same accepted-work history"
import { describe, expect, it } from "vitest";
import { cycleBounds, shareBasisPoints } from "../src/projections/projectView.ts";
const terms = { maintainerShare: { setting: 500, history: [] } } as never;
describe("cycle recorded padded", () => {
  it("still bounds its month and reads its share", () => {
    expect(cycleBounds(" 2026-12 ")).toEqual(cycleBounds("2026-12"));
    expect(cycleBounds("\t2026-12\n").from).toBeLessThan(cycleBounds("2026-12").to);
    expect(shareBasisPoints(terms, " 2026-12 ")).toBe(shareBasisPoints(terms, "2026-12"));
  });
  it("still rejects a blank or out-of-range cycle", () => {
    expect(() => cycleBounds("   ")).toThrow(RangeError);
    expect(() => cycleBounds(" 2026-13 ")).toThrow(RangeError);
    expect(() => shareBasisPoints(terms, "  ")).toThrow(RangeError);
  });
});
