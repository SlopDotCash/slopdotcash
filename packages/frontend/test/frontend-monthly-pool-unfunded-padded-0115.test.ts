// spec/frontend/presentation.md, "Amounts display exactly in their asset's decimals with grouped whole digits and no trailing fraction zeros"
import { describe, expect, it } from "vitest";
import { monthlyPoolLabel, monthlyPoolUnfunded } from "../src/kernels/assetText.ts";
const pool = (fundingState: string, committedMinor: bigint) => ({ fundingState, committedMinor, monthlyCapDisplay: "$100" }) as never;
describe("monthly pool recorded padded as committed", () => {
  it("is not unfunded and shows its funded amount", () => {
    expect(monthlyPoolUnfunded(pool("committed", 50_000_000n))).toBe(false);
    expect(monthlyPoolUnfunded(pool(" Committed ", 50_000_000n))).toBe(false);
    expect(monthlyPoolUnfunded(pool("COMMITTED", 50_000_000n))).toBe(false);
    expect(monthlyPoolLabel(pool(" Committed ", 50_000_000n))).toBe("$50 funded · $100 monthly");
  });
  it("still reads as unfunded when pledged or when nothing is committed", () => {
    expect(monthlyPoolUnfunded(pool(" pledged ", 50_000_000n))).toBe(true);
    expect(monthlyPoolUnfunded(pool(" Committed ", 0n))).toBe(true);
    expect(monthlyPoolLabel(pool(" pledged ", 50_000_000n))).toBe("$100 monthly · not funded");
  });
});
