// spec/frontend/projections.md, "Award, funding and settlement status are independent facts"
import { describe, expect, it } from "vitest";
import { formatCycleMonth } from "../src/screens/payouts/status.ts";

describe("formatCycleMonth", () => {
  it("names a real cycle month", () => {
    expect(formatCycleMonth("2026-12")).toBe("December 2026");
    expect(formatCycleMonth("2027-01")).toBe("January 2027");
  });

  it("shows a malformed period as recorded instead of throwing while rendering payouts", () => {
    expect(formatCycleMonth("2026-13")).toBe("2026-13");
    expect(formatCycleMonth("2026-00")).toBe("2026-00");
    expect(formatCycleMonth("2026-12-01")).toBe("2026-12-01");
    expect(formatCycleMonth("")).toBe("");
  });
});
