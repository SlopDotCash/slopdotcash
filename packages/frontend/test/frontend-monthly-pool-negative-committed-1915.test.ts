// spec/frontend/projections.md, "A month that is not Funded says it is unfunded, and an owner's own text adds no amount"
import { describe, expect, it } from "vitest";
import { monthlyPoolLabel, monthlyPoolUnfunded } from "../src/kernels/assetText.ts";
describe("monthly pool negative committed amount", () => {
  it("reads as not funded below zero", () => {
    expect(monthlyPoolUnfunded({ committedMinor: -5n, fundingState: "committed", monthlyCapDisplay: "$250" })).toBe(true);
    expect(monthlyPoolLabel({ committedMinor: -5n, fundingState: "committed", monthlyCapDisplay: "$250" }, { kind: "stablecoin", symbol: "USDC", decimals: 6 })).toBe("$250 monthly \u00b7 not funded");
  });
  it("still reads an ordinary pool as before", () => {
    expect(monthlyPoolUnfunded({ committedMinor: 5n, fundingState: "committed", monthlyCapDisplay: "$250" })).toBe(false);
    expect(monthlyPoolUnfunded({ committedMinor: 0n, fundingState: "committed", monthlyCapDisplay: "$250" })).toBe(true);
    expect(monthlyPoolUnfunded({ committedMinor: 5n, fundingState: "pledged", monthlyCapDisplay: "$250" })).toBe(true);
  });
});
