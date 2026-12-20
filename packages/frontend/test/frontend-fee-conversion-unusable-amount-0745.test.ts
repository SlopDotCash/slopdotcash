import { describe, expect, it } from "vitest";
import { convertedAmount } from "../src/screens/admin/feeReport.ts";
import { rewardNetwork } from "../src/screens/setup/fields/rewardAsset.ts";

describe("fee conversion amount", () => {
  it("formats a canonical amount in stablecoin units", () => {
    const stablecoin = rewardNetwork("base")?.stablecoin;
    expect(stablecoin).toBeDefined();
    if (stablecoin === undefined) return;
    expect(convertedAmount("base", stablecoin.address, "1500000")).toBe(`1.5 ${stablecoin.symbol}`);
  });

  it("reads an unusable amount as base units instead of throwing", () => {
    const stablecoin = rewardNetwork("base")?.stablecoin;
    expect(stablecoin).toBeDefined();
    if (stablecoin === undefined) return;
    for (const amount of ["1.5", "-5", "1e6", " 1500000"]) {
      expect(convertedAmount("base", stablecoin.address, amount)).toBe(`${amount} base units of token ${stablecoin.address}`);
    }
  });
});
