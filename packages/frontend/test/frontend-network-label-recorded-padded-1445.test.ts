// spec/frontend/presentation.md, "Amounts display exactly in their asset's decimals with grouped whole digits and no trailing fraction zeros"
import { describe, expect, it } from "vitest";
import { networkLabel } from "../src/kernels/assetText.ts";
describe("network label recording spelling", () => {
  it("labels a padded network the same as an ordinary one", () => {
    expect(networkLabel(" Base-Mainnet ")).toBe("Base");
    expect(networkLabel("SOLANA_DEVNET")).toBe("Solana Devnet (test)");
    expect(networkLabel("robinhood mainnet")).toBe("Robinhood Chain");
    expect(networkLabel(" Custom Net ")).toBe("Custom Net");
  });
  it("still labels an ordinary network as before", () => {
    expect(networkLabel("base-mainnet")).toBe("Base");
    expect(networkLabel("ethereum")).toBe("Ethereum");
    expect(networkLabel("custom-net")).toBe("custom-net");
  });
});
