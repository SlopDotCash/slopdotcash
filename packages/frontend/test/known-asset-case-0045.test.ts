// spec/frontend/presentation.md, "Project tokens have one dollar prefix while native and approved stablecoin tickers have none"
import { describe, expect, it } from "vitest";
import { knownAsset } from "../src/kernels/assetText.ts";

describe("known asset spelling", () => {
  it("names the native ticker for a capitalised network and padded address", () => {
    const asset = { network: " Base-Mainnet ", assetAddress: " 0x0000000000000000000000000000000000000000 ", assetDecimals: 18 };
    expect(knownAsset(asset)).toEqual({ kind: "native", symbol: "ETH" });
  });

  it("still names no ticker for an unlisted asset or network", () => {
    expect(knownAsset({ network: "base-mainnet", assetAddress: "0xabc", assetDecimals: 18 })).toBeUndefined();
    expect(knownAsset({ network: "mars", assetAddress: "0x0000000000000000000000000000000000000000", assetDecimals: 18 })).toBeUndefined();
  });
});
