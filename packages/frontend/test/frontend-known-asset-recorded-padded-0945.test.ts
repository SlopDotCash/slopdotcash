// spec/frontend/presentation.md, "Project tokens have one dollar prefix while native and approved stablecoin tickers have none"
import { describe, expect, it } from "vitest";
import { knownAsset, listedAsset } from "../src/kernels/assetText.ts";
const usdc = "0x036cbd53842c5426634e7929541ec2318f3dcf7e";
describe("known asset recording spelling", () => {
  it("names a padded known asset the same as an ordinary one", () => {
    const ordinary = knownAsset({ network: "base-sepolia", assetAddress: usdc, assetDecimals: 6 });
    const padded = knownAsset({ network: " Base_Sepolia ", assetAddress: ` 0X${usdc.slice(2).toUpperCase()} `, assetDecimals: 6 });
    expect(padded).toEqual(ordinary);
    expect(padded).toEqual({ kind: "stablecoin", symbol: "USDC" });
    const listed = listedAsset(" Base Sepolia " as never, ` ${usdc} `);
    expect(listed).toEqual({ network: "base-sepolia", assetAddress: usdc, assetDecimals: 6 });
  });
  it("still names an ordinary known asset as before", () => {
    expect(knownAsset({ network: "base-sepolia", assetAddress: usdc, assetDecimals: 6 })).toEqual({ kind: "stablecoin", symbol: "USDC" });
    expect(knownAsset({ network: "base-sepolia", assetAddress: "0x0000000000000000000000000000000000000000", assetDecimals: 18 })).toEqual({ kind: "native", symbol: "ETH" });
    expect(knownAsset({ network: "nowhere", assetAddress: usdc, assetDecimals: 6 })).toBeUndefined();
    expect(knownAsset({ network: "base-sepolia", assetAddress: "0x1111111111111111111111111111111111111111", assetDecimals: 6 })).toBeUndefined();
  });
});
