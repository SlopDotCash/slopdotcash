import { describe, expect, it } from "vitest";
import { fundingAmount } from "../src/screens/setup/status/checks.ts";

describe("fundingAmount symbol spelling", () => {
  it("reads a native or stablecoin symbol in another case or padded as that coin", () => {
    expect(fundingAmount("1000000", 6, "usdc", "base")).toBe("1 USDC");
    expect(fundingAmount("1000000000000000000", 18, " eth ", "base")).toBe("1 ETH");
  });

  it("keeps a project token symbol as written, with its dollar prefix", () => {
    expect(fundingAmount("1000000", 6, "weth", "base")).toBe("1 $weth");
  });
});
