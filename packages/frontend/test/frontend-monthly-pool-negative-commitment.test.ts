// spec/frontend/presentation.md, "Amounts display exactly in their asset's decimals with grouped whole digits and no trailing fraction zeros"
import { describe, expect, it } from "vitest";
import { monthlyPoolLabel, monthlyPoolUnfunded } from "../src/kernels/assetText.ts";

describe("monthly pool funding label", () => {
  it("reads a negative commitment as not funded", () => {
    expect(monthlyPoolUnfunded({ committedMinor: -1n, fundingState: "committed" })).toBe(true);
    expect(monthlyPoolLabel({ committedMinor: -250_000_000n, fundingState: "committed", monthlyCapDisplay: "$250" })).toBe("$250 monthly \u00b7 not funded");
  });
  it("still reads positive and zero commitments as before", () => {
    expect(monthlyPoolUnfunded({ committedMinor: 1n, fundingState: "committed" })).toBe(false);
    expect(monthlyPoolUnfunded({ committedMinor: 0n, fundingState: "committed" })).toBe(true);
    expect(monthlyPoolUnfunded({ committedMinor: 5n, fundingState: "pledged" })).toBe(true);
  });
});
