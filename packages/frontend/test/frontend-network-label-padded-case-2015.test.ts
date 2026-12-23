// spec/frontend/presentation.md, "Amounts display exactly in their asset's decimals with grouped whole digits and no trailing fraction zeros"
import { describe, expect, it } from "vitest";
import { networkLabel } from "../src/kernels/assetText.ts";
describe("network label recorded padded or in capitals", () => {
  it("still shows the label when the recorded network is padded or capitalised", () => {
    expect(networkLabel(" base-mainnet ")).toBe("Base");
    expect(networkLabel("BASE-MAINNET")).toBe("Base");
    expect(networkLabel(" Solana-Devnet ")).toBe("Solana Devnet (test)");
  });
  it("still shows a canonical label and an unknown network as recorded", () => {
    expect(networkLabel("base-mainnet")).toBe("Base");
    expect(networkLabel("unlisted-network")).toBe("unlisted-network");
    expect(networkLabel(" Unlisted-Network ")).toBe("Unlisted-Network");
    expect(networkLabel("__proto__")).toBe("__proto__");
  });
});
