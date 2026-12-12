// spec/frontend/projections.md, "Ordinary public payment rows require finalized evidence and a public account"
import { describe, expect, it } from "vitest";
import { assetUrl } from "../src/kernels/explorers.ts";

describe("linking an asset to its explorer page", () => {
  it("links a blank token address to the explorer itself, not an empty token page", () => {
    expect(assetUrl({ kind: "token", network: "base", address: "" })).toBe("https://basescan.org/");
    expect(assetUrl({ kind: "token", network: "solana", address: "  " })).toBe("https://solscan.io/");
  });

  it("trims a padded token address like a transaction id", () => {
    expect(assetUrl({ kind: "token", network: "base", address: " 0xabc " })).toBe("https://basescan.org/token/0xabc");
    expect(assetUrl({ kind: "token", network: "solana", address: " Abcpump " })).toBe("https://pump.fun/coin/Abcpump");
  });
});
