// spec/frontend/presentation.md, "Amounts display exactly in their asset's decimals with grouped whole digits and no trailing fraction zeros"
import { describe, expect, it } from "vitest";
import { knownAsset } from "../src/kernels/assetText.ts";
const usdc = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
describe("payment recorded with a padded network or asset address", () => {
  it("still names its known asset", () => {
    expect(knownAsset({ network: " Base-Mainnet ", assetAddress: usdc, assetDecimals: 6 })).toEqual({ kind: "stablecoin", symbol: "USDC" });
    expect(knownAsset({ network: "base-mainnet", assetAddress: ` ${usdc} `, assetDecimals: 6 })).toEqual({ kind: "stablecoin", symbol: "USDC" });
    expect(knownAsset({ network: "BASE-MAINNET", assetAddress: `\t${usdc}\n`, assetDecimals: 6 })).toEqual({ kind: "stablecoin", symbol: "USDC" });
  });
  it("reads an ordinary recording as before and still names nothing unknown", () => {
    expect(knownAsset({ network: "base-mainnet", assetAddress: usdc, assetDecimals: 6 })).toEqual({ kind: "stablecoin", symbol: "USDC" });
    expect(knownAsset({ network: " nowhere ", assetAddress: usdc, assetDecimals: 6 })).toBeUndefined();
    expect(knownAsset({ network: "base-mainnet", assetAddress: " 0x0000000000000000000000000000000000000001 ", assetDecimals: 6 })).toBeUndefined();
    expect(knownAsset({ network: " base-mainnet ", assetAddress: usdc, assetDecimals: 18 })).toBeUndefined();
  });
});
