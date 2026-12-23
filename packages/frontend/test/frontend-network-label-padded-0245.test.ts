// spec/frontend/projections.md, "Ordinary public payment rows require finalized evidence and a public account"
import { describe, expect, it } from "vitest";
import { networkLabel } from "../src/kernels/assetText.ts";
describe("network recorded padded", () => {
  it("still reads as its network label", () => {
    expect(networkLabel(" Base-Mainnet ")).toBe("Base");
    expect(networkLabel("SOLANA-DEVNET")).toBe("Solana Devnet (test)");
    expect(networkLabel("\tethereum-sepolia\n")).toBe("Ethereum Sepolia (test)");
    expect(networkLabel("anvil")).toBe("Local EVM test");
  });
  it("still reads an unlisted or blank network as itself", () => {
    expect(networkLabel(" unlisted-network ")).toBe("unlisted-network");
    expect(networkLabel(" __proto__ ")).toBe("__proto__");
    expect(networkLabel("   ")).toBe("");
  });
});
