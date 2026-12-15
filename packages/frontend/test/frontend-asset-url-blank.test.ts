// spec/frontend/projections.md, "Ordinary public payment rows require finalized evidence and a public account"
import { describe, expect, it } from "vitest";
import { assetUrl } from "../src/kernels/explorers.ts";

describe("asset url", () => {
  it("links a blank address to the explorer itself", () => {
    expect(assetUrl({ kind: "token", network: "solana", address: "  " })).toBe("https://solscan.io/");
    expect(assetUrl({ kind: "token", network: "base", address: "" })).toBe("https://basescan.org/");
  });
  it("still links a present token address", () => {
    expect(assetUrl({ kind: "token", network: "base", address: " 0xabc " })).toBe("https://basescan.org/token/0xabc");
    expect(assetUrl({ kind: "native", network: "solana", address: "" })).toBe("https://solscan.io/");
  });
});
