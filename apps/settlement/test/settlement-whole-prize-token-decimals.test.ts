// spec/settlement/prizePots.md, "A pot pays in the network's stablecoin or a reviewed project token"
import { describe, expect, it } from "vitest";
import { wholePrizeTokens } from "../src/kernels/prizeTokens.ts";

describe("wholePrizeTokens decimals bound", () => {
  it("counts impossible decimals and counts as none instead of throwing", () => {
    expect(wholePrizeTokens(5n, -1)).toBe(0n);
    expect(wholePrizeTokens(5n, 6.5)).toBe(0n);
    expect(wholePrizeTokens(5n, 256)).toBe(0n);
    expect(wholePrizeTokens(-5n, 6)).toBe(0n);
  });
  it("still scales whole counts by real decimals", () => {
    expect(wholePrizeTokens(5n, 6)).toBe(5000000n);
    expect(wholePrizeTokens(1n, 18)).toBe(1000000000000000000n);
    expect(wholePrizeTokens(0n, 6)).toBe(0n);
  });
});
