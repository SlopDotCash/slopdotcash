// spec/fees/conversion.md, "Each evaluation records one outcome from the pinned order of checks"
import { describe, expect, it } from "vitest";
import { venuesOf } from "../src/solana/bytes.ts";

describe("Jupiter route plan venues", () => {
  it("trims venue labels and drops blank and repeated ones without spending the eight slots on them", () => {
    const plan = [
      { swapInfo: { label: " Raydium " } },
      { swapInfo: { label: "" } },
      { swapInfo: { label: "  " } },
      { swapInfo: { label: "Raydium" } },
      { swapInfo: { label: "Orca" } },
      ...Array.from({ length: 8 }, (_, index) => ({ swapInfo: { label: `V${index}` } })),
    ];
    expect(venuesOf(plan)).toEqual(["Raydium", "Orca", "V0", "V1", "V2", "V3", "V4", "V5"]);
    expect(venuesOf(null)).toEqual([]);
    expect(venuesOf([{ swapInfo: { label: 7 } }, {}, null])).toEqual([]);
  });
});
