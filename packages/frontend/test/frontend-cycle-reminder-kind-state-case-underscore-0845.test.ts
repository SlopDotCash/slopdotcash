import { describe, expect, it } from "vitest";
import { cycleSettlementReminder, fundingCheck } from "../src/kernels/reminders.ts";

const nowMs = Date.parse("2026-12-24T00:00:00.000Z");
const reminder = (kind: string, state: string, settled = false) =>
  cycleSettlementReminder({
    closesAtMs: nowMs + 3 * 24 * 60 * 60 * 1000,
    capMinor: 100n,
    kind: kind as never,
    nowMs,
    settled,
    state: state as never,
  });

describe("a monthly pool cycle in capitals or with underscores", () => {
  it("still reminds viewers to check funding", () => {
    expect(reminder("monthly-pool", "live")).toEqual(fundingCheck);
    expect(reminder("Monthly_Pool", "LIVE")).toEqual(fundingCheck);
    expect(reminder("MONTHLY-POOL", "Payment_Ready")).toEqual(reminder("monthly-pool", "payment-ready"));
    expect(reminder("Monthly_Pool", "LIVE", true)).toBeUndefined();
  });
});
