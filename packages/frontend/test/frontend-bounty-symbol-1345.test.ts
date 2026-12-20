// spec/security/terms.md, "Paid terms carry their split, funding policy, eligibility class and asset"
import { describe, expect, it } from "vitest";
import { rewardAssetChoice } from "../src/flows/security/bountyAsset.ts";

const choice = (tokenSymbol: string) =>
  rewardAssetChoice({ network: "base", assetKind: "token", tokenAddress: "0x1111111111111111111111111111111111111111", tokenSymbol });

describe("rewardAssetChoice token symbol", () => {
  it("refuses a symbol with no letter or digit in it", () => {
    expect(choice("...").kind).toBe("invalid");
    expect(choice("$-_").kind).toBe("invalid");
  });

  it("still accepts a symbol that names the token", () => {
    expect(choice("ABC").kind).toBe("asset");
    expect(choice("$ABC").kind).toBe("asset");
  });
});
