// spec/frontend/presentation.md, "Project tokens have one dollar prefix while native and approved stablecoin tickers have none"
import { describe, expect, it } from "vitest";
import { paymentAssetSymbol } from "../src/kernels/assetText.ts";

const named = {
  kind: "token" as const,
  symbol: "ABC",
  decimals: 18,
  network: " Base " as never,
  address: "0xabc0000000000000000000000000000000000001",
};

describe("named payment token spelling", () => {
  it("names the ticker for a capitalised network and padded address", () => {
    const asset = { network: " Base-Mainnet ", assetAddress: " 0xABC0000000000000000000000000000000000001 ", assetDecimals: 18 };
    expect(paymentAssetSymbol(asset, named)).toBe("$ABC");
  });

  it("still names the ticker ordinarily and none for a different token", () => {
    const asset = { network: "base-mainnet", assetAddress: named.address, assetDecimals: 18 };
    expect(paymentAssetSymbol(asset, { ...named, network: "base" as never })).toBe("$ABC");
    expect(paymentAssetSymbol({ ...asset, assetAddress: "0xdef0000000000000000000000000000000000002" }, named)).toBeUndefined();
  });
});
