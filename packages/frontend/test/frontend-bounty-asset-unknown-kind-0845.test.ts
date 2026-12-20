import { describe, expect, it } from "vitest";
import { rewardAssetChoice } from "../src/flows/security/bountyAsset.ts";

describe("reward asset choice", () => {
  it("still chooses the named kinds", () => {
    expect(rewardAssetChoice({ network: "base", assetKind: "native", tokenAddress: "", tokenSymbol: "" }).kind).toBe("asset");
    expect(rewardAssetChoice({ network: "base", assetKind: "stablecoin", tokenAddress: "", tokenSymbol: "" }).kind).toBe("asset");
  });

  it("refuses an unknown kind instead of returning it as the choice", () => {
    expect(rewardAssetChoice({ network: "base", assetKind: "mystery" as never, tokenAddress: "", tokenSymbol: "" })).toEqual({
      kind: "invalid",
      message: "Choose a native coin, stablecoin or token",
    });
    expect(rewardAssetChoice({ network: "base", assetKind: "" as never, tokenAddress: "", tokenSymbol: "" }).kind).toBe("invalid");
  });
});
