// spec/frontend/views.md, "A cycle reminds viewers to check funding from seven days before close only for an unsettled monthly pool with a non-zero cap"
import { describe, expect, it } from "vitest";
import { cycleSettlementReminder } from "../src/kernels/reminders.ts";

const day = 86_400_000;

describe("funding reminder clock", () => {
  it("shows no reminder for a non-finite clock or unknown state", () => {
    expect(cycleSettlementReminder({ closesAtMs: 7 * day, capMinor: 10n, kind: "monthly-pool", nowMs: day, settled: false, state: "live" })).toBeDefined();
    expect(cycleSettlementReminder({ closesAtMs: 0, capMinor: 10n, kind: "monthly-pool", nowMs: Number.NaN, settled: false, state: "live" })).toBeUndefined();
    expect(cycleSettlementReminder({ closesAtMs: Number.POSITIVE_INFINITY, capMinor: 10n, kind: "monthly-pool", nowMs: day, settled: false, state: "live" })).toBeUndefined();
    expect(cycleSettlementReminder({ closesAtMs: 7 * day, capMinor: 10n, kind: "monthly-pool", nowMs: day, settled: false, state: "unknown" as never })).toBeUndefined();
  });
});
