// spec/frontend/presentation.md, "Amounts display exactly in their asset's decimals with grouped whole digits and no trailing fraction zeros"
import { describe, expect, it } from "vitest";
import { networkLabel } from "../src/kernels/assetText.ts";
describe("network recorded padded or capitalised", () => {
  it("still shows its label", () => {
    expect(networkLabel("base-mainnet")).toBe("Base");
    expect(networkLabel(" Base-Mainnet ")).toBe("Base");
    expect(networkLabel("BASE-SEPOLIA")).toBe("Base Sepolia (test)");
    expect(networkLabel("\tsolana-mainnet\n")).toBe("Solana");
    expect(networkLabel(" Ethereum ")).toBe("Ethereum");
  });
  it("still shows an unknown network by its own name", () => {
    expect(networkLabel(" nowhere ")).toBe("nowhere");
    expect(networkLabel("")).toBe("");
    expect(networkLabel("   ")).toBe("");
  });
});
