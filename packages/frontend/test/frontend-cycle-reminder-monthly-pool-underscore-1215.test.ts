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

describe("a cycle recorded with underscores", () => {
  it("still reads its funding reminder", () => {
    expect(reminder("monthly_pool", "live")).toEqual(fundingCheck);
    expect(reminder("Monthly Pool", "LIVE")).toEqual(fundingCheck);
    expect(reminder("monthly_pool", "closed_no_awards")).toEqual(reminder("monthly-pool", "closed-no-awards"));
    expect(reminder("monthly-pool", "live")).toEqual(fundingCheck);
  });
  it("still gives a settled cycle no reminder", () => {
    expect(reminder("monthly_pool", "live", true)).toBeUndefined();
  });
});
