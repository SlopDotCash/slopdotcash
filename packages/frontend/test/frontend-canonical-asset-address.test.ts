import { describe, expect, it } from "vitest";
import { NETWORKS } from "@repo/settlement/kernels/networks";
import { canonicalAssetAddress } from "../src/flows/security/bountyAsset.ts";

describe("canonical asset address", () => {
  it("names no native sentinel as a token address", () => {
    expect(canonicalAssetAddress(NETWORKS["base-mainnet"], "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee")).toBeUndefined();
    expect(canonicalAssetAddress(NETWORKS["base-mainnet"], "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE")).toBeUndefined();
    expect(canonicalAssetAddress(NETWORKS["solana-mainnet"], "11111111111111111111111111111111")).toBeUndefined();
    expect(canonicalAssetAddress(NETWORKS["base-mainnet"], "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913")).toBe("0x833589fcd6edb6e08f4c7c32d4f71b54bda02913");
  });
});
