// spec/frontend/views.md, "A cycle reminds viewers to check funding from seven days before close only for an unsettled monthly pool with a non-zero cap"
import { describe, expect, it } from "vitest";
import { cycleSettlementReminder, fundingCheck } from "../src/kernels/reminders.ts";
const reminderOf = (kind: string, state: string, extra: object = {}) =>
  cycleSettlementReminder({ closesAtMs: 1_000_000_000, capMinor: 100n, kind, nowMs: 1_000_000_000 - 86_400_000, settled: false, state, ...extra } as unknown as Parameters<typeof cycleSettlementReminder>[0]);
describe("cycle settlement reminder recording spelling", () => {
  it("reminds for a padded cycle the same as an ordinary one", () => {
    expect(reminderOf(" Monthly_Pool ", " LIVE ")).toEqual(fundingCheck);
    expect(reminderOf("MONTHLY POOL", "live")).toEqual(fundingCheck);
  });
  it("still reminds for an ordinary cycle as before", () => {
    expect(reminderOf("monthly-pool", "live")).toEqual(fundingCheck);
    expect(reminderOf("external-prize-share", "live")).toBeUndefined();
    expect(reminderOf("monthly-pool", "live", { settled: true })).toBeUndefined();
    expect(reminderOf("monthly-pool", "live", { capMinor: 0n })).toBeUndefined();
  });
});
