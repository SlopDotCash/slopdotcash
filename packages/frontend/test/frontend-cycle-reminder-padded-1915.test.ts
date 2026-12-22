// spec/frontend/views.md, "A cycle reminds viewers to check funding from seven days before close only for an unsettled monthly pool with a non-zero cap"
import { describe, expect, it } from "vitest";
import { cycleSettlementReminder, fundingCheck } from "../src/kernels/reminders.ts";

const cycle = (padded: boolean) => ({
  closesAtMs: 1_000_000_000,
  capMinor: 5n,
  kind: padded ? " Monthly-Pool " : "monthly-pool",
  nowMs: 1_000_000_000 - 86_400_000,
  settled: false,
  state: padded ? " Live " : "live",
});

describe("cycle reminder recording spelling", () => {
  it("reminds for a padded cycle the same as an ordinary one", () => {
    expect(cycleSettlementReminder(cycle(true) as never)).toEqual(cycleSettlementReminder(cycle(false) as never));
    expect(cycleSettlementReminder(cycle(false) as never)).toEqual(fundingCheck);
  });

  it("still shows no reminder once settled or with no cap", () => {
    expect(cycleSettlementReminder({ ...cycle(true), settled: true } as never)).toBeUndefined();
    expect(cycleSettlementReminder({ ...cycle(true), capMinor: 0n } as never)).toBeUndefined();
  });
});
