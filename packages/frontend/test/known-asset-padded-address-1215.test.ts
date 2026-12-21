import { describe, expect, it } from "vitest";
import { knownAsset } from "../src/kernels/assetText.ts";

describe("knownAsset", () => {
  it("names a reviewed asset whose address arrives padded", () => {
    expect(knownAsset({ network: "base-mainnet", assetAddress: " 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913 ", assetDecimals: 6 })).toEqual({
      kind: "stablecoin",
      symbol: "USDC",
    });
  });

  it("still names nothing for an unreviewed address", () => {
    expect(knownAsset({ network: "base-mainnet", assetAddress: "0x0000000000000000000000000000000000000001", assetDecimals: 6 })).toBeUndefined();
  });
});
