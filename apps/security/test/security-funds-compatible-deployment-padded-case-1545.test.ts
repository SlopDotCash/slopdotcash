import { describe, expect, it } from "vitest";
import { fundsCompatible } from "../src/program/manifest.ts";

const funds = {
  currency: " USDC ",
  decimals: 6,
  network: "base",
  freeMinor: "100",
  snapshotAt: "2026-12-25T00:00:00.000Z",
  availableMinor: "100",
  assetAddress: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
  deploymentNetwork: " Base_Mainnet ",
};

describe("security funds compatibility spelling reading", () => {
  it("reads a padded deployment network and currency as that deployment", () => {
    expect(fundsCompatible({ currency: "USDC", decimals: 6, network: "base" }, funds)).toBe(true);
    expect(fundsCompatible({ currency: "USDG", decimals: 6, network: "base" }, funds)).toBe(false);
    expect(fundsCompatible({ currency: "USDC", decimals: 6, network: "base" }, { ...funds, deploymentNetwork: "nowhere" })).toBe(false);
    expect(fundsCompatible(undefined, funds)).toBe(false);
  });
});
