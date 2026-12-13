// spec/settlement/prizePots.md, "A pot pays in the network's stablecoin or a reviewed project token"
import { describe, expect, it } from "vitest";
import { wholePrizeTokens } from "../src/kernels/prizeTokens.ts";

describe("wholePrizeTokens", () => {
  it("never throws on unreadable decimals", () => {
    expect(wholePrizeTokens(5n, -1)).toBe(0n);
    expect(wholePrizeTokens(5n, 1.5)).toBe(0n);
    expect(wholePrizeTokens(5n, Number.NaN)).toBe(0n);
    expect(wholePrizeTokens(5n, 6)).toBe(5_000_000n);
    expect(wholePrizeTokens(5n, 0)).toBe(5n);
  });
});
