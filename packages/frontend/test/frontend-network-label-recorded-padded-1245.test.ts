// spec/frontend/presentation.md, "Amounts display exactly in their asset's decimals with grouped whole digits and no trailing fraction zeros"
import { describe, expect, it } from "vitest";
import { networkLabel } from "../src/kernels/assetText.ts";
describe("network label recording spelling", () => {
  it("labels a padded network the same as an ordinary one", () => {
    expect(networkLabel(" Base-Mainnet ")).toBe("Base");
    expect(networkLabel("SOLANA-DEVNET")).toBe("Solana Devnet (test)");
    expect(networkLabel(" Ethereum ")).toBe("Ethereum");
  });
  it("still labels an ordinary network as before", () => {
    expect(networkLabel("base-mainnet")).toBe("Base");
    expect(networkLabel("anvil")).toBe("Local EVM test");
    expect(networkLabel("unlisted-network")).toBe("unlisted-network");
    expect(networkLabel("__proto__")).toBe("__proto__");
  });
});
