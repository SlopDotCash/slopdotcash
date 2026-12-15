// spec/frontend/presentation.md, "Amounts display exactly in their asset's decimals with grouped whole digits and no trailing fraction zeros"
import { describe, expect, it } from "vitest";
import { monthlyPoolUnfunded } from "../src/kernels/assetText.ts";

describe("monthlyPoolUnfunded negative committed amount", () => {
  it("reads a negative committed amount as unfunded", () => {
    expect(monthlyPoolUnfunded({ fundingState: "committed", committedMinor: -1n })).toBe(true);
    expect(monthlyPoolUnfunded({ fundingState: "committed", committedMinor: -1000000n })).toBe(true);
  });

  it("keeps zero, pledged, and positive committed pools as before", () => {
    expect(monthlyPoolUnfunded({ fundingState: "committed", committedMinor: 0n })).toBe(true);
    expect(monthlyPoolUnfunded({ fundingState: "pledged", committedMinor: 100n })).toBe(true);
    expect(monthlyPoolUnfunded({ fundingState: "committed", committedMinor: 100n })).toBe(false);
  });
});
