// spec/frontend/presentation.md, "Amounts display exactly in their asset's decimals with grouped whole digits and no trailing fraction zeros"
import { describe, expect, it } from "vitest";
import { networkLabel } from "../src/kernels/assetText.ts";

describe("network recorded padded or in another case", () => {
  it("keeps its label", () => {
    expect(networkLabel(" Base-Mainnet ")).toBe("Base");
    expect(networkLabel("SOLANA-DEVNET")).toBe(networkLabel("solana-devnet"));
    expect(networkLabel(" ethereum ")).toBe("Ethereum");
  });

  it("leaves an unknown network as recorded", () => {
    expect(networkLabel("unknown-net")).toBe("unknown-net");
  });
});
