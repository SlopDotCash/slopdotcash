import { describe, expect, it } from "vitest";
import { formatCycleMonth } from "../src/screens/payouts/status.ts";
describe("cycle month unreadable", () => {
  it("an unreadable cycle month shows as recorded instead of throwing", () => {
    expect(formatCycleMonth("2026-13")).toBe("2026-13");
    expect(formatCycleMonth("not-a-month")).toBe("not-a-month");
    expect(formatCycleMonth("2026-12")).toBe("December 2026");
  });
});
