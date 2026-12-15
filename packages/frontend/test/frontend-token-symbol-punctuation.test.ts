// spec/security/terms.md, "Paid terms carry their split, funding policy, eligibility class and asset"
import { describe, expect, it } from "vitest";
import { rewardAssetChoice } from "../src/flows/security/bountyAsset.ts";
const choice = (tokenSymbol: string) => rewardAssetChoice({ network: "base", assetKind: "token", tokenAddress: `0x${"1".repeat(40)}`, tokenSymbol });
describe("token symbol punctuation", () => {
  it("a symbol of punctuation alone names no token", () => {
    expect(choice("...").kind).toBe("invalid");
    expect(choice("---").kind).toBe("invalid");
    expect(choice("$").kind).toBe("invalid");
  });
  it("a symbol with a letter still reads", () => {
    expect(choice("ABC").kind).toBe("asset");
    expect(choice("$ABC").kind).toBe("asset");
  });
});
