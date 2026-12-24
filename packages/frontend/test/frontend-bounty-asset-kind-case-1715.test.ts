import { describe, expect, it } from "vitest";
import { assetBaseUnits, rewardAssetChoice } from "../src/flows/security/bountyAsset.ts";

describe("a reward asset recorded in another spelling", () => {
  it("still resolves a capitalised kind on a capitalised network", () => {
    const choice = rewardAssetChoice({ network: " Base " as never, assetKind: " Native " as never, tokenAddress: "", tokenSymbol: "" });
    expect(choice.kind).toBe("asset");
    if (choice.kind === "asset") {
      expect(choice.asset.network).toBe("base");
      expect(choice.asset.kind).toBe("native");
      expect(choice.asset.symbol).toBe("ETH");
    }
  });
  it("reports an unknown kind as invalid instead of returning the word", () => {
    const choice = rewardAssetChoice({ network: "base" as never, assetKind: "coin" as never, tokenAddress: "", tokenSymbol: "" });
    expect(choice.kind).toBe("invalid");
  });
  it("still parses a padded amount and refuses a grouped one", () => {
    expect(assetBaseUnits(" 1.50 ", 6)).toEqual({ kind: "units", minor: "1500000" });
    expect(assetBaseUnits("1,50", 6).kind).toBe("invalid");
    expect(assetBaseUnits("2", 6)).toEqual({ kind: "units", minor: "2000000" });
  });
});
