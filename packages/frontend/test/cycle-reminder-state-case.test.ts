// spec/frontend/views.md, "A cycle reminds viewers to check funding from seven days before close only for an unsettled monthly pool with a non-zero cap"
import { describe, expect, it } from "vitest";
import { cycleSettlementReminder, fundingCheck, type CycleRewardKind, type CycleState } from "../src/kernels/reminders.ts";

describe("cycleSettlementReminder", () => {
  it("a cycle recorded with a padded or capitalised state or kind still reminds viewers", () => {
    const nowMs = 1_000_000_000_000;
    const reminder = cycleSettlementReminder({
      closesAtMs: nowMs + 6 * 86_400_000,
      capMinor: 100n,
      kind: " Monthly-Pool " as CycleRewardKind,
      nowMs,
      settled: false,
      state: " Live " as CycleState,
    });
    expect(reminder).toBe(fundingCheck);
  });
});
