// spec/frontend/views.md, "A cycle reminds viewers to check funding from seven days before close only for an unsettled monthly pool with a non-zero cap"
import { describe, expect, it } from "vitest";
import { type CycleRewardKind, type CycleState, cycleSettlementReminder, fundingCheck } from "../src/kernels/reminders.ts";

const closesAtMs = Date.parse("2026-12-01T00:00:00Z");
const day = 86_400_000;

describe("cycle kind or state recorded padded or in another case", () => {
  it("still reminds in its last week", () => {
    expect(cycleSettlementReminder({
      closesAtMs,
      capMinor: 250_000_000n,
      kind: " Monthly-Pool " as CycleRewardKind,
      nowMs: closesAtMs - day,
      settled: false,
      state: " Live " as CycleState,
    })).toBe(fundingCheck);
  });

  it("reminds nobody for an unrecognised record or unusable time", () => {
    const base = { closesAtMs, capMinor: 250_000_000n, kind: "monthly-pool" as CycleRewardKind, nowMs: closesAtMs - day, settled: false, state: "live" as CycleState };
    expect(cycleSettlementReminder({ ...base, state: "unknown" as CycleState })).toBeUndefined();
    expect(cycleSettlementReminder({ ...base, nowMs: Number.NaN })).toBeUndefined();
  });
});
