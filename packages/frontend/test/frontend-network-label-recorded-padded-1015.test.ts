// spec/frontend/presentation.md, "Project tokens have one dollar prefix while native and approved stablecoin tickers have none"
import { describe, expect, it } from "vitest";
import { networkLabel } from "../src/kernels/assetText.ts";
describe("network label recording spelling", () => {
  it("names a padded network the same as an ordinary one", () => {
    expect(networkLabel(" Base_Sepolia ")).toBe(networkLabel("base-sepolia"));
    expect(networkLabel(" Base_Sepolia ")).toBe("Base Sepolia (test)");
    expect(networkLabel("BASE MAINNET")).toBe("Base");
    expect(networkLabel(" Ethereum_Sepolia ")).toBe("Ethereum Sepolia (test)");
    expect(networkLabel(" Solana Devnet ")).toBe("Solana Devnet (test)");
  });
  it("still names an ordinary network as before", () => {
    expect(networkLabel("base-sepolia")).toBe("Base Sepolia (test)");
    expect(networkLabel("ethereum")).toBe("Ethereum");
    expect(networkLabel("anvil")).toBe("Local EVM test");
    expect(networkLabel("nowhere")).toBe("nowhere");
  });
});
