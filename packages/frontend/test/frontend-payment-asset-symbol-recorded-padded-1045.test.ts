// spec/frontend/presentation.md, "Project tokens have one dollar prefix while native and approved stablecoin tickers have none"
import { describe, expect, it } from "vitest";
import { paymentAssetSymbol, type NamedRewardAsset, type PaymentAsset } from "../src/kernels/assetText.ts";
const usdc = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
const token = "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const knownOf = (network: string, assetAddress: string): PaymentAsset => ({ network, assetAddress, assetDecimals: 6 });
const namedOf = (patch: Record<string, string>): NamedRewardAsset =>
  ({ kind: "token", symbol: "SLOP", decimals: 18, network: "base", address: token, ...patch }) as NamedRewardAsset;
describe("payment asset symbol recording spelling", () => {
  it("names a padded payment asset the same as an ordinary one", () => {
    expect(paymentAssetSymbol(knownOf(" Base_Mainnet ", " " + usdc.toUpperCase() + " "))).toBe("USDC");
    expect(paymentAssetSymbol(knownOf("Base Mainnet", usdc))).toBe("USDC");
    const asset: PaymentAsset = { network: " Base Mainnet ", assetAddress: " " + token.toUpperCase() + " ", assetDecimals: 18 };
    const named = namedOf({ kind: " Token ", symbol: " SLOP ", network: " Base ", address: " " + token.toUpperCase() + " " });
    expect(paymentAssetSymbol(asset, named)).toBe("$SLOP");
  });
  it("still names an ordinary payment asset as before", () => {
    expect(paymentAssetSymbol(knownOf("base-mainnet", usdc))).toBe("USDC");
    const asset: PaymentAsset = { network: "base-mainnet", assetAddress: token, assetDecimals: 18 };
    expect(paymentAssetSymbol(asset, namedOf({}))).toBe("$SLOP");
    expect(paymentAssetSymbol(asset, namedOf({ network: "ethereum" }))).toBeUndefined();
    expect(paymentAssetSymbol(knownOf("nowhere", usdc))).toBeUndefined();
  });
});
