import { describe, expect, it } from "vitest";
import { cycleSettlementReminder } from "../src/kernels/reminders.ts";

const closesAtMs = Date.parse("2026-12-31T00:00:00Z");
const day = 86_400_000;
const reminder = (kind: string, state: string, offsetDays: number) =>
  cycleSettlementReminder({
    closesAtMs,
    capMinor: 100_000_000n,
    kind: kind as never,
    nowMs: closesAtMs + offsetDays * day,
    settled: false,
    state: state as never,
  });

describe("a cycle recorded with underscores", () => {
  it("still reads its funding reminder exactly as the hyphen spelling", () => {
    const offsets = [-6, -3, -1, 0, 1, 3, 6];
    for (const offset of offsets) {
      expect(reminder("monthly_pool", "live", offset)).toEqual(reminder("monthly-pool", "live", offset));
      expect(reminder("monthly_pool", "closed_no_awards", offset)).toEqual(reminder("monthly-pool", "closed-no-awards", offset));
      expect(reminder("Monthly Pool", "Payment Ready", offset)).toEqual(reminder("monthly-pool", "payment-ready", offset));
    }
    expect(offsets.some((offset) => reminder("monthly_pool", "live", offset) !== undefined)).toBe(true);
    expect(reminder("external_prize_share", "live", -1)).toBeUndefined();
  });
});
