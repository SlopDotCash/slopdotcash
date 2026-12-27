// spec/frontend/projections.md, "Ordinary public payment rows require finalized evidence and a public account"
import { describe, expect, it } from "vitest";
import { assetUrl } from "../src/kernels/explorers.ts";

describe("asset explorer links", () => {
  it("links a token to its explorer page", () => {
    expect(assetUrl({ kind: "token", network: "ethereum", address: "0xabc" })).toBe("https://etherscan.io/token/0xabc");
    expect(assetUrl({ kind: "token", network: "solana", address: "Abcpump" })).toBe("https://pump.fun/coin/Abcpump");
    expect(assetUrl({ kind: "native", network: "base", address: "0x000" })).toBe("https://basescan.org/");
  });

  it("trims a padded address and sends a blank one to the explorer root", () => {
    expect(assetUrl({ kind: "token", network: "ethereum", address: " 0xabc " })).toBe("https://etherscan.io/token/0xabc");
    expect(assetUrl({ kind: "token", network: "ethereum", address: "   " })).toBe("https://etherscan.io/");
    expect(assetUrl({ kind: "token", network: "base", address: "" })).toBe("https://basescan.org/");
    expect(assetUrl({ kind: "token", network: "solana", address: " Abcpump " })).toBe("https://pump.fun/coin/Abcpump");
    expect(assetUrl({ kind: "token", network: "solana", address: "  " })).toBe("https://solscan.io/");
    expect(assetUrl({ kind: "stablecoin", network: "robinhood", address: "\t0xdef\n" })).toBe("https://robinhoodchain.blockscout.com/token/0xdef");
  });
});
