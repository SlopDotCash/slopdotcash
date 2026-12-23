// spec/frontend/presentation.md, "Project tokens have one dollar prefix while native and approved stablecoin tickers have none"
import { describe, expect, it } from "vitest";
import { knownAsset, knownAssetSymbol, listedAsset } from "../src/kernels/assetText.ts";
const usdc = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
const plain = { network: "base-mainnet", assetAddress: usdc, assetDecimals: 6 };
describe("known asset recorded padded", () => {
  it("still reads as its ticker", () => {
    expect(knownAsset(plain)).toBeDefined();
    expect(knownAsset({ network: " Base-Mainnet ", assetAddress: ` ${usdc.toUpperCase()} `, assetDecimals: 6 })).toEqual(knownAsset(plain));
    expect(knownAssetSymbol({ network: "BASE-MAINNET", assetAddress: `\t${usdc}\n`, assetDecimals: 6 })).toBe(knownAssetSymbol(plain));
    expect(listedAsset(" Base-Mainnet " as never, ` ${usdc} `)).toEqual({ network: "base-mainnet", assetAddress: usdc, assetDecimals: 6 });
  });
  it("still names nothing for an unknown network, address or decimals count", () => {
    expect(knownAsset({ network: " nowhere ", assetAddress: usdc, assetDecimals: 6 })).toBeUndefined();
    expect(knownAsset({ network: " base-mainnet ", assetAddress: " 0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa ", assetDecimals: 6 })).toBeUndefined();
    expect(knownAsset({ network: " base-mainnet ", assetAddress: usdc, assetDecimals: 18 })).toBeUndefined();
    expect(listedAsset(" nowhere " as never, usdc)).toBeUndefined();
  });
});
