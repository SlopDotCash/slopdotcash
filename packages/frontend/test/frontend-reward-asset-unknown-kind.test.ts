// spec/security/terms.md, "Paid terms carry their split, funding policy, eligibility class and asset"
import { describe, expect, it } from "vitest";
import { rewardAssetChoice } from "../src/flows/security/bountyAsset.ts";

describe("rewardAssetChoice", () => {
  it("an asset kind this build does not name is invalid, not returned as itself", () => {
    const choice = rewardAssetChoice({
      network: "base",
      assetKind: "points" as never,
      tokenAddress: "",
      tokenSymbol: "",
    });
    expect(choice.kind).toBe("invalid");
  });
  it("a named kind still resolves", () => {
    expect(rewardAssetChoice({ network: "base", assetKind: "native", tokenAddress: "", tokenSymbol: "" }).kind).toBe("asset");
  });
});
