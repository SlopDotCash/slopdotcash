// spec/frontend/views.md, "Cycle archive filters keep only selections that a published cycle supports"
import { describe, expect, it } from "vitest";
import { paidCycle } from "../src/screens/cycles/fixtures.ts";
import { indexValid } from "../src/screens/projects/summary.ts";

const indexWith = (cycleId: string) => ({
  schemaVersion: "1" as const,
  generatedAt: "2026-11-10T00:00:00.000Z",
  cycles: [{ ...paidCycle, cycleId }],
});

describe("cycle index month", () => {
  it("accepts a published cycle in a real month", () => {
    expect(indexValid(indexWith("2026-10"))).toBe(true);
  });

  it.each(["2026-13", "2026-00", "foo", "2026-1"])("refuses a cycle whose id %j is not a real month", (cycleId) => {
    expect(indexValid(indexWith(cycleId))).toBe(false);
  });
});
