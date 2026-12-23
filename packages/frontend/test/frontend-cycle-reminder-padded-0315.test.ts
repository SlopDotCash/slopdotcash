// spec/frontend/views.md, "A cycle reminds viewers to check funding from seven days before close only for an unsettled monthly pool with a non-zero cap"
import { describe, expect, it } from "vitest";
import { cycleSettlementReminder, fundingCheck } from "../src/kernels/reminders.ts";
const closesAtMs = Date.parse("2026-12-01T00:00:00Z");
const week = 604_800_000;
const reminder = (over: Record<string, unknown> = {}) =>
  cycleSettlementReminder({ closesAtMs, capMinor: 250_000_000n, kind: "monthly-pool", nowMs: closesAtMs - week, settled: false, state: "live", ...over } as never);
describe("cycle recorded padded", () => {
  it("still reminds viewers to check funding in its last week", () => {
    expect(reminder()).toBe(fundingCheck);
    expect(reminder({ kind: " Monthly-Pool ", state: " Live " })).toBe(fundingCheck);
    expect(reminder({ kind: "MONTHLY-POOL", state: " Review " })).toBe(fundingCheck);
    expect(reminder({ state: "\tpayment-ready\n" })).toBe(fundingCheck);
  });
  it("still shows no reminder outside the funding-check case", () => {
    expect(reminder({ state: " Paid " })).toBeUndefined();
    expect(reminder({ kind: " External-Prize-Share ", state: " Live " })).toBeUndefined();
    expect(reminder({ kind: " Monthly-Pool ", state: " Live ", settled: true })).toBeUndefined();
    expect(reminder({ kind: " Monthly-Pool ", state: " Live ", capMinor: 0n })).toBeUndefined();
    expect(reminder({ kind: " Monthly-Pool ", state: " Live ", nowMs: closesAtMs - week - 1 })).toBeUndefined();
  });
});
