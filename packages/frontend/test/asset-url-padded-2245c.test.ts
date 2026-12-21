// spec/frontend/views.md, "A project card shows one reward variant per registry policy, and a paid bounty-only program replaces ordinary work on cards"; spec/frontend/projections.md, "Ordinary public payment rows require finalized evidence and a public account"
import { describe, expect, it } from "vitest";
import { assetUrl } from "../src/kernels/explorers.ts";

describe("assetUrl", () => {
  it("links a padded token address to that token", () => {
    expect(assetUrl({ kind: "token", network: "ethereum", address: " 0xabc " })).toBe("https://etherscan.io/token/0xabc");
    expect(assetUrl({ kind: "token", network: "solana", address: " Abcpump " })).toBe("https://pump.fun/coin/Abcpump");
    expect(assetUrl({ kind: "token", network: "solana", address: "  " })).toBe("https://solscan.io/");
    expect(assetUrl({ kind: "token", network: "base", address: "" })).toBe("https://basescan.org/");
  });

  it("still links an ordinary token address", () => {
    expect(assetUrl({ kind: "token", network: "ethereum", address: "0xabc" })).toBe("https://etherscan.io/token/0xabc");
    expect(assetUrl({ kind: "native", network: "solana", address: "11111111111111111111111111111111" })).toBe("https://solscan.io/");
  });
});
