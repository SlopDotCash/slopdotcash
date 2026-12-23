// spec/frontend/views.md, "A cycle reminds viewers to check funding from seven days before close only for an unsettled monthly pool with a non-zero cap"
import { describe, expect, it } from "vitest";
import { cycleSettlementReminder, fundingCheck } from "../src/kernels/reminders.ts";

const nowMs = Date.parse("2026-12-20T00:00:00Z");
const cycle = (pad: boolean, settled = false) => ({
  closesAtMs: nowMs + 3 * 86_400_000,
  capMinor: 100n,
  kind: pad ? " Monthly_Pool " : "monthly-pool",
  nowMs,
  settled,
  state: pad ? " Live " : "live",
}) as never;

describe("cycle reminder recording spelling", () => {
  it("reads a padded cycle the same as an ordinary one", () => {
    expect(cycleSettlementReminder(cycle(true))).toEqual(fundingCheck);
    expect(cycleSettlementReminder(cycle(false))).toEqual(fundingCheck);
    expect(cycleSettlementReminder({ ...cycle(false), state: " Payment_Ready " } as never))
      .toEqual(cycleSettlementReminder({ ...cycle(false), state: "payment-ready" } as never));
  });

  it("still shows no reminder once the cycle is settled or unknown", () => {
    expect(cycleSettlementReminder(cycle(true, true))).toBeUndefined();
    expect(cycleSettlementReminder({ ...cycle(false), kind: "external-prize-share" } as never)).toBeUndefined();
    expect(cycleSettlementReminder({ ...cycle(false), state: "mystery" } as never)).toBeUndefined();
    expect(cycleSettlementReminder({ ...cycle(false), capMinor: 0n })).toBeUndefined();
  });
});
