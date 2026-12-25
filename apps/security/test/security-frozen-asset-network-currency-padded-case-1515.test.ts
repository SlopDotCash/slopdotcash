import { describe, expect, it } from "vitest";
import { frozenAsset } from "../src/program/manifest.ts";

describe("security frozen asset spelling reading", () => {
  it("reads a padded or capitalised network and currency as themselves", () => {
    const asset = { network: " Base ", address: " 0x833589fcd6edb6e08f4c7c32d4f71b54bda02913 ", symbol: " USDC ", decimals: 6 };
    expect(frozenAsset({ asset, currency: " usdc ", decimals: 6 })).toEqual({ chain: "base", address: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", symbol: "USDC", decimals: 6 });
    expect(frozenAsset({ network: " Solana ", currency: "usdc", decimals: 6 })?.symbol).toBe("USDC");
    expect(frozenAsset({ network: "base", currency: "DAI", decimals: 6 })).toBeUndefined();
    expect(frozenAsset({ network: "nowhere", currency: "USDC", decimals: 6 })).toBeUndefined();
  });
});
