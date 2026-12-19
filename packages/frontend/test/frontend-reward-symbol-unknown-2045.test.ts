// spec/frontend/presentation.md, "Project tokens have one dollar prefix while native and approved stablecoin tickers have none"
import { describe, expect, it } from "vitest";
import { rewardNetwork, rewardSymbol } from "../src/screens/setup/fields/rewardAsset.ts";

describe("reward symbol", () => {
  it("does not throw on an unknown asset kind or chain", () => {
    expect(rewardSymbol({ network: "base", assetKind: "wrapped" as never, tokenSymbol: "ABC" })).toBe("token");
    expect(rewardNetwork("nowhere" as never)).toBeUndefined();
  });

  it("reads a dollar-only token symbol as unnamed and trims a padded one", () => {
    expect(rewardSymbol({ network: "base", assetKind: "token", tokenSymbol: " $$ " })).toBe("token");
    expect(rewardSymbol({ network: "base", assetKind: "token", tokenSymbol: " ABC " })).toBe("ABC");
  });
});
