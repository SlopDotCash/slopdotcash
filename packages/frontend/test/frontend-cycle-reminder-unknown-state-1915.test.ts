// spec/frontend/views.md, "A cycle reminds viewers to check funding from seven days before close only for an unsettled monthly pool with a non-zero cap"
import { describe, expect, it } from "vitest";
import { cycleSettlementReminder, fundingCheck } from "../src/kernels/reminders.ts";
const closesAtMs = Date.parse("2026-12-01T00:00:00Z");
const cycle = (over: Record<string, unknown>) =>
  cycleSettlementReminder({ closesAtMs, capMinor: 250_000_000n, kind: "monthly-pool", nowMs: closesAtMs - 86_400_000, settled: false, state: "live", ...over } as never);
describe("cycle reminder unknown record", () => {
  it("shows no reminder for an unknown state, kind or time", () => {
    expect(cycle({ state: "paused" })).toBeUndefined();
    expect(cycle({ state: "" })).toBeUndefined();
    expect(cycle({ kind: "monthly_pool" })).toBeUndefined();
    expect(cycle({ nowMs: Number.NaN })).toBeUndefined();
    expect(cycle({ nowMs: Number.POSITIVE_INFINITY })).toBeUndefined();
    expect(cycle({ closesAtMs: Number.NaN })).toBeUndefined();
  });
  it("still reminds an ordinary unsettled monthly pool as before", () => {
    expect(cycle({})).toBe(fundingCheck);
    expect(cycle({ kind: "external-prize-share" })).toBeUndefined();
    expect(cycle({ settled: true })).toBeUndefined();
    expect(cycle({ state: "paid" })).toBeUndefined();
  });
});
