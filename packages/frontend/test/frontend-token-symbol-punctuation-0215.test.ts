import { describe, expect, it } from "vitest";
import { rewardAssetChoice } from "../src/flows/security/bountyAsset.ts";

const choiceFor = (tokenSymbol: string) =>
  rewardAssetChoice({
    network: "base",
    assetKind: "token",
    tokenAddress: "0x1111111111111111111111111111111111111111",
    tokenSymbol,
  });

describe("token symbol shape", () => {
  it("rejects symbols made only of punctuation", () => {
    for (const symbol of ["$", "-", "...", "_", "$.", "-SLOP", "_SLOP"]) {
      expect(choiceFor(symbol).kind).toBe("invalid");
    }
  });

  it("still accepts ordinary and dollar-prefixed symbols", () => {
    for (const symbol of ["SLOP", "$SLOP", "USDC.e", "1INCH", "A"]) {
      expect(choiceFor(symbol).kind).toBe("asset");
    }
  });
});
