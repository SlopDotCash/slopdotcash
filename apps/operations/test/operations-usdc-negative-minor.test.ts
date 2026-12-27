// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { aggregateDisclosure, aggregateProposal } from "../src/release/record/agg.ts";

const citation = 'spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"';

function disclosure(minor: unknown) {
  return aggregateDisclosure({
    reconstructedBasis: { capMinor: minor },
    totals: {
      allocatedMinor: minor,
      observedAmountMinor: minor,
      byState: {
        unclaimed: { amountMinor: minor },
        "held-below-minimum": { amountMinor: minor },
      },
    },
  });
}

describe("disclosure USDC amounts", () => {
  it(`publishes non-negative minor units as USDC (${citation})`, () => {
    const d = disclosure("1500000");
    expect([d.capUsdc, d.allocatedUsdc, d.paidUsdc, d.unclaimedUsdc, d.heldUsdc]).toEqual([
      1.5, 1.5, 1.5, 1.5, 1.5,
    ]);
    expect(disclosure(0).paidUsdc).toBe(0);
    expect(aggregateProposal({ capMinor: 2000000 }).capUsdc).toBe(2);
  });

  it(`publishes no negative USDC amount from negative minor units (${citation})`, () => {
    for (const minor of ["-1500000", -1500000, -1500000n]) {
      const d = disclosure(minor);
      expect([d.capUsdc, d.allocatedUsdc, d.paidUsdc, d.unclaimedUsdc, d.heldUsdc]).toEqual([
        0, 0, 0, 0, 0,
      ]);
      expect(aggregateProposal({ capMinor: minor }).capUsdc).toBe(0);
    }
  });
});
