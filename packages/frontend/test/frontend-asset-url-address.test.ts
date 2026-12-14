// spec/frontend/projections.md, "Ordinary public payment rows require finalized evidence and a public account"
import { describe, expect, it } from "vitest";
import { assetUrl } from "../src/kernels/explorers.ts";

describe("asset explorer links", () => {
  it("links no token page for an asset naming no address", () => {
    expect(assetUrl({ kind: "token", network: "solana", address: "" })).toBe("https://solscan.io/");
    expect(assetUrl({ kind: "token", network: "base", address: "   " })).toBe("https://basescan.org/");
    expect(assetUrl({ kind: "token", network: "ethereum", address: " 0xabc " })).toBe("https://etherscan.io/token/0xabc");
    expect(assetUrl({ kind: "token", network: "solana", address: "Abcpump" })).toBe("https://pump.fun/coin/Abcpump");
  });
});
