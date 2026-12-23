// spec/frontend/presentation.md, "Amounts display exactly in their asset's decimals with grouped whole digits and no trailing fraction zeros"
import { describe, expect, it } from "vitest";
import { networkLabel } from "../src/kernels/assetText.ts";
describe("network recorded padded or in capitals", () => {
  it("still shows its label", () => {
    expect(networkLabel(" base-mainnet ")).toBe("Base");
    expect(networkLabel("BASE-SEPOLIA")).toBe("Base Sepolia (test)");
    expect(networkLabel("\tsolana-devnet\n")).toBe("Solana Devnet (test)");
    expect(networkLabel(" Robinhood-Mainnet ")).toBe("Robinhood Chain");
  });
  it("still shows an unknown or prototype-named network as recorded and reads an ordinary one as before", () => {
    expect(networkLabel("ethereum")).toBe("Ethereum");
    expect(networkLabel("anvil")).toBe("Local EVM test");
    expect(networkLabel("unlisted-network")).toBe("unlisted-network");
    expect(networkLabel("toString")).toBe("toString");
    expect(networkLabel("__proto__")).toBe("__proto__");
    expect(networkLabel("")).toBe("");
  });
});
