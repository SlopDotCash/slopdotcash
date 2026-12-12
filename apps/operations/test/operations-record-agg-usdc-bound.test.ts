// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { aggregateCycle, aggregateDisclosure } from "../src/release/record/agg.ts";

const citation = 'spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"';

describe(`record aggregation USDC amounts (${citation})`, () => {
  it("a minor amount past the safe-integer bound or below zero is not a USDC figure", () => {
    const disclosure = aggregateDisclosure({
      projectId: "alpha",
      totals: { allocatedMinor: "9".repeat(400), observedAmountMinor: "-5" },
      reconstructedBasis: { capMinor: `1${"0".repeat(320)}` },
      rows: [],
    });
    expect(disclosure.capUsdc).toBe(0);
    expect(disclosure.allocatedUsdc).toBe(0);
    expect(disclosure.paidUsdc).toBe(0);
    const cycle = aggregateCycle("alpha", "2026-12", [], {
      "proposal.json": { capMinor: "9".repeat(400), allocations: [] },
    });
    expect(cycle.capUsdc).toBe(0);
  });

  it("an ordinary minor amount still converts", () => {
    const disclosure = aggregateDisclosure({
      projectId: "alpha",
      totals: { allocatedMinor: "1500000" },
      reconstructedBasis: { capMinor: 2000000 },
      rows: [],
    });
    expect(disclosure.allocatedUsdc).toBe(1.5);
    expect(disclosure.capUsdc).toBe(2);
  });
});
