// spec/frontend/presentation.md, "Project tokens have one dollar prefix while native and approved stablecoin tickers have none"
import { describe, expect, it } from "vitest";
import { fundingAmount } from "../src/screens/setup/status/checks.ts";

describe("funding amount symbol", () => {
  it("names a lowercase or padded coin symbol without a token dollar prefix", () => {
    expect(fundingAmount("1500000", 6, "usdc", "base")).toBe("1.5 USDC");
    expect(fundingAmount("2000000", 6, " eth ", "base")).toBe("2 ETH");
    expect(fundingAmount("1500000", 6, "   ", "base")).toBe("1.5");
  });

  it("still prefixes a project token and reads an ordinary coin amount", () => {
    expect(fundingAmount("1500000", 6, " flyai ", "base")).toBe("1.5 $flyai");
    expect(fundingAmount("1500000", 6, "USDC", "base")).toBe("1.5 USDC");
  });
});
