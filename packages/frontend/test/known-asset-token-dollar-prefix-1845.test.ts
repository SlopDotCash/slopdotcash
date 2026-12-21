// spec/frontend/presentation.md, "Project tokens have one dollar prefix while native and approved stablecoin tickers have none"
import { describe, expect, it } from "vitest";
import { formatAssetAmount, knownAssetSymbol } from "../src/kernels/assetText.ts";

const slop = { network: "robinhood-mainnet", assetAddress: "0xfeb4e36fa4a2a494ff25ae4a63491e4c584a67ae", assetDecimals: 18 };
const usdc = { network: "base-mainnet", assetAddress: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", assetDecimals: 6 };

describe("known asset symbol", () => {
  it("gives the listed project token its dollar prefix", () => {
    expect(knownAssetSymbol(slop)).toBe("$SLOP");
    expect(formatAssetAmount(1_000_000_000_000_000_000n, slop)).toBe("1 $SLOP");
  });
  it("leaves an approved stablecoin ticker unprefixed", () => {
    expect(knownAssetSymbol(usdc)).toBe("USDC");
    expect(formatAssetAmount(1_500_000n, usdc)).toBe("1.5 USDC");
  });
});
