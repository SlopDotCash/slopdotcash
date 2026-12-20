// spec/fees/conversion.md, "Each evaluation records one outcome from the pinned order of checks"
import { describe, expect, it } from "vitest";
import { venuesOf } from "../src/solana/bytes.ts";

describe("venuesOf", () => {
  it("lists each named venue once and drops blank labels", () => {
    const plan = [
      { swapInfo: { label: "Raydium" } },
      { swapInfo: { label: "" } },
      { swapInfo: { label: "  " } },
      { swapInfo: { label: "Raydium" } },
      { swapInfo: { label: " Orca " } },
      { swapInfo: {} },
      {},
    ];
    expect(venuesOf(plan)).toEqual(["Raydium", "Orca"]);
  });

  it("keeps distinct venues in order, capped at eight", () => {
    const plan = Array.from({ length: 10 }, (_, n) => ({ swapInfo: { label: `venue-${n}` } }));
    expect(venuesOf(plan)).toEqual(["venue-0", "venue-1", "venue-2", "venue-3", "venue-4", "venue-5", "venue-6", "venue-7"]);
    expect(venuesOf(undefined)).toEqual([]);
  });
});
