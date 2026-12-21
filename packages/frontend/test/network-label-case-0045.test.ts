// spec/frontend/presentation.md, "Amounts display exactly in their asset's decimals with grouped whole digits and no trailing fraction zeros"
import { describe, expect, it } from "vitest";
import { networkLabel } from "../src/kernels/assetText.ts";

describe("network label spelling", () => {
  it("labels a network named in capitals or padded", () => {
    expect(networkLabel(" Base-Mainnet ")).toBe("Base");
    expect(networkLabel("SOLANA-DEVNET")).toBe("Solana Devnet (test)");
  });

  it("still labels ordinary and unknown networks as before", () => {
    expect(networkLabel("ethereum")).toBe("Ethereum");
    expect(networkLabel(" some-chain ")).toBe("some-chain");
  });
});
