// spec/frontend/projections.md, "Award, funding and settlement status are independent facts"
import { describe, expect, it } from "vitest";
import { formatCycleMonth } from "../src/screens/payouts/status.ts";

describe("payout cycle month", () => {
  it("names a real calendar month", () => {
    expect(formatCycleMonth("2026-01")).toBe("January 2026");
    expect(formatCycleMonth("2026-12")).toBe("December 2026");
  });

  it("shows a period that is not a calendar month as written instead of throwing", () => {
    expect(formatCycleMonth("2026-13")).toBe("2026-13");
    expect(formatCycleMonth("2026-00")).toBe("2026-00");
    expect(formatCycleMonth("2026-1")).toBe("2026-1");
    expect(formatCycleMonth("")).toBe("");
  });
});
