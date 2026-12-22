// spec/frontend/views.md, "A cycle reminds viewers to check funding from seven days before close only for an unsettled monthly pool with a non-zero cap"
import { describe, expect, it } from "vitest";
import { cycleSettlementReminder } from "../src/kernels/reminders.ts";

const closesAtMs = Date.UTC(2026, 11, 29);
const args = { closesAtMs, capMinor: 100n, nowMs: closesAtMs - 86_400_000, settled: false };

describe("cycle reminder recording spelling", () => {
  it("reminds a padded kind and state the same as an ordinary one", () => {
    const plain = cycleSettlementReminder({ ...args, kind: "monthly-pool", state: "live" });
    expect(cycleSettlementReminder({ ...args, kind: " Monthly-Pool " as never, state: " Live " as never })).toEqual(plain);
    expect(cycleSettlementReminder({ ...args, kind: " Monthly-Pool " as never, state: " Review " as never })).toEqual(
      cycleSettlementReminder({ ...args, kind: "monthly-pool", state: "review" }),
    );
    expect(cycleSettlementReminder({ ...args, settled: true, kind: " Monthly-Pool " as never, state: " Live " as never })).toBeUndefined();
  });
});
