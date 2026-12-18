// spec/frontend/views.md, "A cycle reminds viewers to check funding from seven days before close only for an unsettled monthly pool with a non-zero cap"
import { describe, expect, it } from "vitest";
import { type CycleState, cycleSettlementReminder, fundingCheck } from "../src/kernels/reminders.ts";

describe("funding reminder cycle state", () => {
  it("names no reminder for a state outside the known cycle states", () => {
    const closesAtMs = Date.parse("2026-12-01T00:00:00Z");
    const base = { closesAtMs, capMinor: 250_000_000n, kind: "monthly-pool" as const, nowMs: closesAtMs - 86_400_000, settled: false };
    expect(cycleSettlementReminder({ ...base, state: "live" })).toBe(fundingCheck);
    for (const state of ["constructor", "__proto__", "toString", "unknown"]) {
      expect(cycleSettlementReminder({ ...base, state: state as unknown as CycleState })).toBeUndefined();
    }
  });
});
