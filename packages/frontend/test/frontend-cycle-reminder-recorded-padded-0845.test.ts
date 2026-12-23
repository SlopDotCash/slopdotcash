// spec/frontend/views.md, "A cycle reminds viewers to check funding from seven days before close only for an unsettled monthly pool with a non-zero cap"
import { describe, expect, it } from "vitest";
import { cycleSettlementReminder, cycleSettlementReminderForRecorded, fundingCheck } from "../src/kernels/reminders.ts";

const closesAtMs = Date.parse("2026-12-01T00:00:00Z");
const base = { closesAtMs, capMinor: 250_000_000n, nowMs: closesAtMs, settled: false };

describe("cycle reminder recording spelling", () => {
  it("names a padded cycle the same as an ordinary one", () => {
    expect(cycleSettlementReminderForRecorded({ ...base, kind: " Monthly_Pool ", state: " Live " })).toEqual(fundingCheck);
    expect(cycleSettlementReminderForRecorded({ ...base, kind: "MONTHLY POOL", state: "PAYMENT_READY" })).toEqual(fundingCheck);
  });

  it("still names an ordinary cycle as before", () => {
    expect(cycleSettlementReminderForRecorded({ ...base, kind: "monthly-pool", state: "live" })).toEqual(
      cycleSettlementReminder({ ...base, kind: "monthly-pool", state: "live" }),
    );
    expect(cycleSettlementReminderForRecorded({ ...base, kind: "monthly-pool", state: "paid" })).toBeUndefined();
    expect(cycleSettlementReminderForRecorded({ ...base, kind: "mystery", state: "live" })).toBeUndefined();
    expect(cycleSettlementReminderForRecorded({ ...base, kind: "monthly-pool", state: "" })).toBeUndefined();
  });
});
