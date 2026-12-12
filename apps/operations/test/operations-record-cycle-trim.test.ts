// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { aggregateCycle, aggregateMonths } from "../src/release/record/agg.ts";

describe("aggregateCycle identity fields", () => {
  it("publishes padded kind, status and settlement chain trimmed, and counts a padded paid settlement", () => {
    const cycle = aggregateCycle("eliza", "2026-07", ["proposal.json", "settlement.json"], {
      "proposal.json": { kind: " reward-allocation ", status: " approved ", allocations: [] },
      "settlement.json": {
        status: " paid ",
        chain: " base ",
        settledAt: "2026-08-01T00:00:00.000Z",
        recipients: [{ paidMinor: "1000000" }],
      },
    });
    expect(cycle).toMatchObject({ kind: "reward-allocation", status: "approved" });
    expect(cycle.settlement).toMatchObject({ chain: "base", paidUsdc: 1, transfers: 1 });
    const months = aggregateMonths([cycle], {});
    expect(months[0]?.pools).toHaveLength(1);
  });

  it("leaves plain fields unchanged and still ignores an unpaid settlement", () => {
    const cycle = aggregateCycle("slop", "2026-08", ["proposal.json", "settlement.json"], {
      "proposal.json": { kind: "reward-allocation", status: "draft", allocations: [] },
      "settlement.json": { status: "pending", chain: "base", recipients: [{ paidMinor: "1000000" }] },
    });
    expect(cycle).toMatchObject({ kind: "reward-allocation", status: "draft", settlement: null });
  });
});
