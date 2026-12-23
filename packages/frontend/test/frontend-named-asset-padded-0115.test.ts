// spec/frontend/presentation.md, "Project tokens have one dollar prefix while native and approved stablecoin tickers have none"
import { describe, expect, it } from "vitest";
import { type NamedRewardAsset, type PaymentAsset, paymentAssetSymbol } from "../src/kernels/assetText.ts";
const token = "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const asset = (patch: Partial<PaymentAsset>): PaymentAsset => ({ network: "base-mainnet", assetAddress: token, assetDecimals: 18, ...patch });
const named = (patch: Record<string, string>): NamedRewardAsset =>
  ({ kind: "token", symbol: "SLOP", decimals: 18, network: "base", address: token, ...patch }) as NamedRewardAsset;
describe("named asset recorded padded", () => {
  it("still names its ticker", () => {
    expect(paymentAssetSymbol(asset({}), named({}))).toBe("$SLOP");
    expect(paymentAssetSymbol(asset({ network: " Base-Mainnet ", assetAddress: ` ${token.toUpperCase()} ` }), named({ network: " Base ", address: ` ${token} ` }))).toBe("$SLOP");
    expect(paymentAssetSymbol(asset({ network: "BASE-MAINNET" }), named({ network: "BASE" }))).toBe("$SLOP");
  });
  it("still names nothing for a different network, address or decimals count", () => {
    expect(paymentAssetSymbol(asset({ network: " ethereum " }), named({}))).toBeUndefined();
    expect(paymentAssetSymbol(asset({ assetAddress: " 0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb " }), named({}))).toBeUndefined();
    expect(paymentAssetSymbol(asset({ assetDecimals: 6 }), named({}))).toBeUndefined();
    expect(paymentAssetSymbol(asset({}), named({ network: " nowhere " }))).toBeUndefined();
  });
});
