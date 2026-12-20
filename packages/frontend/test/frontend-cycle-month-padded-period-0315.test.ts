// spec/frontend/projections.md, "Payment states keep award, funding and settlement apart"
import { describe, expect, it } from "vitest";
import { formatCycleMonth } from "../src/screens/payouts/status.ts";

describe("cycle month recorded padded", () => {
  it("is still formatted as its own month", () => {
    expect(formatCycleMonth(" 2026-12 ")).toBe(formatCycleMonth("2026-12"));
  });

  it("still rejects a blank period", () => {
    expect(() => formatCycleMonth(" ")).toThrow(RangeError);
  });
});
