// spec/frontend/projections.md, "Ordinary public payment rows require finalized evidence and a public account"
import { describe, expect, it } from "vitest";
import { assetUrl } from "../src/kernels/explorers.ts";

describe("an asset address written with padding", () => {
  it("links to the address the padding names, like a transaction id", () => {
    expect(assetUrl({ kind: "token", network: "ethereum", address: " 0xabc " })).toBe("https://etherscan.io/token/0xabc");
    expect(assetUrl({ kind: "token", network: "solana", address: " Abcpump " })).toBe("https://pump.fun/coin/Abcpump");
    expect(assetUrl({ kind: "stablecoin", network: "base", address: "\t0xabc\n" })).toBe("https://basescan.org/token/0xabc");
  });

  it("links a blank token address to the explorer itself, not an empty token page", () => {
    expect(assetUrl({ kind: "token", network: "ethereum", address: "   " })).toBe("https://etherscan.io/");
    expect(assetUrl({ kind: "token", network: "solana", address: "" })).toBe("https://solscan.io/");
  });

  it("keeps unpadded addresses and native assets as they were", () => {
    expect(assetUrl({ kind: "token", network: "ethereum", address: "0xabc" })).toBe("https://etherscan.io/token/0xabc");
    expect(assetUrl({ kind: "native", network: "solana", address: "11111111111111111111111111111111" })).toBe("https://solscan.io/");
  });
});
