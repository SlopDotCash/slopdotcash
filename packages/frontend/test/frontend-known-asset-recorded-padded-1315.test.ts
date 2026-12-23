// spec/frontend/presentation.md, "Amounts display exactly in their asset's decimals with grouped whole digits and no trailing fraction zeros"
import { describe, expect, it } from "vitest";
import { knownAsset } from "../src/kernels/assetText.ts";
const usdc = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
describe("known asset recording spelling", () => {
  it("recognises a padded asset the same as an ordinary one", () => {
    expect(knownAsset({ network: " Base-Mainnet ", assetAddress: ` ${usdc} `, assetDecimals: 6 })).toEqual({ kind: "stablecoin", symbol: "USDC" });
    expect(knownAsset({ network: "SOLANA-MAINNET", assetAddress: " 11111111111111111111111111111111 ", assetDecimals: 9 })).toEqual({ kind: "native", symbol: "SOL" });
  });
  it("still recognises an ordinary asset as before", () => {
    expect(knownAsset({ network: "base-mainnet", assetAddress: usdc, assetDecimals: 6 })).toEqual({ kind: "stablecoin", symbol: "USDC" });
    expect(knownAsset({ network: "base-mainnet", assetAddress: usdc, assetDecimals: 18 })).toBeUndefined();
    expect(knownAsset({ network: "unlisted-network", assetAddress: usdc, assetDecimals: 6 })).toBeUndefined();
  });
});
