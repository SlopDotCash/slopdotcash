// spec/frontend/views.md, "A cycle reminds viewers to check funding from seven days before close only for an unsettled monthly pool with a non-zero cap"
import { describe, expect, it } from "vitest";
import { cycleSettlementReminder } from "../src/kernels/reminders.ts";

const cycle = (pad: (value: string) => string) => ({
  closesAtMs: 1_000_000, capMinor: 100n, kind: pad("monthly-pool"), nowMs: 1_000_000,
  settled: false, state: pad("live"),
}) as never;
const padded = (value: string) => ` ${value} `;
const plain = (value: string) => value;

describe("cycle reminder recording spelling", () => {
  it("reminds a padded monthly pool the same as an ordinary one", () => {
    expect(cycleSettlementReminder(cycle(padded))).toEqual(cycleSettlementReminder(cycle(plain)));
    expect(cycleSettlementReminder({ ...cycle(plain), kind: " External-Prize-Share " } as never)).toBeUndefined();
    expect(cycleSettlementReminder({ ...cycle(plain), state: " Weird " } as never)).toBeUndefined();
  });
});
