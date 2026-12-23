// spec/frontend/views.md, "A cycle reminds viewers to check funding from seven days before close only for an unsettled monthly pool with a non-zero cap"
import { describe, expect, it } from "vitest";
import { cycleSettlementReminder, fundingCheck, type CycleRewardKind, type CycleState } from "../src/kernels/reminders.ts";
const closesAtMs = Date.parse("2026-12-01T00:00:00Z");
const week = 604_800_000;
const reminderOf = (kind: string, state: string, before = week) =>
  cycleSettlementReminder({
    closesAtMs,
    capMinor: 250_000_000n,
    kind: kind as CycleRewardKind,
    nowMs: closesAtMs - before,
    settled: false,
    state: state as CycleState,
  });
describe("cycle reminder recording spelling", () => {
  it("reminds a padded cycle the same as an ordinary one", () => {
    expect(reminderOf(" Monthly_Pool ", " Live ")).toBe(reminderOf("monthly-pool", "live"));
    expect(reminderOf(" Monthly_Pool ", " Live ")).toBe(fundingCheck);
    expect(reminderOf("monthly pool", " Payment Ready ", 0)).toBe(fundingCheck);
    expect(reminderOf(" MONTHLY-POOL ", " Review ", 0)).toBe(fundingCheck);
  });
  it("still reads an ordinary cycle as before", () => {
    expect(reminderOf("monthly-pool", "live")).toBe(fundingCheck);
    expect(reminderOf("monthly-pool", "paid", 0)).toBeUndefined();
    expect(reminderOf(" Monthly_Pool ", " Paid ", 0)).toBeUndefined();
    expect(reminderOf(" External_Prize_Share ", " Live ", 0)).toBeUndefined();
    expect(reminderOf(" Monthly_Pool ", " Live ", week + 1)).toBeUndefined();
  });
});
