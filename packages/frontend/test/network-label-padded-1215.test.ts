import { describe, expect, it } from "vitest";
import { networkLabel } from "../src/kernels/assetText.ts";

describe("networkLabel", () => {
  it("reads a padded network name as its label", () => {
    expect(networkLabel(" base-mainnet ")).toBe("Base");
    expect(networkLabel("solana-devnet")).toBe("Solana Devnet (test)");
  });

  it("still shows an unknown network as given", () => {
    expect(networkLabel("some-chain")).toBe("some-chain");
  });
});
