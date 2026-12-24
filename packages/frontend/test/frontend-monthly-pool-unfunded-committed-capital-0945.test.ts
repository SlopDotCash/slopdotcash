import { describe, expect, it } from "vitest";
import { monthlyPoolLabel, monthlyPoolUnfunded } from "../src/kernels/assetText.ts";

describe("a monthly pool funding state written in capitals", () => {
  it("still reads as funded", () => {
    expect(monthlyPoolUnfunded({ committedMinor: 5n, fundingState: "Committed" } as never)).toBe(false);
    expect(monthlyPoolUnfunded({ committedMinor: 5n, fundingState: "COMMITTED" } as never)).toBe(false);
    expect(monthlyPoolUnfunded({ committedMinor: 5n, fundingState: "committed" })).toBe(false);
    expect(monthlyPoolUnfunded({ committedMinor: 5n, fundingState: "pledged" })).toBe(true);
    expect(monthlyPoolUnfunded({ committedMinor: 0n, fundingState: "Committed" } as never)).toBe(true);
    expect(
      monthlyPoolLabel({ committedMinor: 5_000_000n, fundingState: "Committed", monthlyCapDisplay: "$10" } as never),
    ).toBe("$5 funded \u00b7 $10 monthly");
  });
});
