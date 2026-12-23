// spec/frontend/views.md, "A cycle reminds viewers to check funding from seven days before close only for an unsettled monthly pool with a non-zero cap"
import { describe, expect, it } from "vitest";
import { cycleSettlementReminder, fundingCheck } from "../src/kernels/reminders.ts";
const closesAtMs = Date.parse("2026-12-01T00:00:00Z");
const reminderOf = (kind: string, state: string, settled = false, capMinor = 250_000_000n) =>
  cycleSettlementReminder({ closesAtMs, capMinor, kind, nowMs: closesAtMs, settled, state } as unknown as Parameters<typeof cycleSettlementReminder>[0]);
describe("cycle reminder recording spelling", () => {
  it("reminds for a padded cycle the same as an ordinary one", () => {
    expect(reminderOf(" Monthly Pool ", " Live ")).toBe(fundingCheck);
    expect(reminderOf("MONTHLY_POOL", "Payment Ready")).toBe(fundingCheck);
    expect(reminderOf(" Monthly Pool ", " Paid ")).toBeUndefined();
    expect(reminderOf(" External Prize Share ", " Live ")).toBeUndefined();
  });
  it("still reminds for an ordinary cycle as before", () => {
    expect(reminderOf("monthly-pool", "live")).toBe(fundingCheck);
    expect(reminderOf("monthly-pool", "paid")).toBeUndefined();
    expect(reminderOf("external-prize-share", "live")).toBeUndefined();
    expect(reminderOf("monthly-pool", "live", true)).toBeUndefined();
    expect(reminderOf("monthly-pool", "live", false, 0n)).toBeUndefined();
  });
});
