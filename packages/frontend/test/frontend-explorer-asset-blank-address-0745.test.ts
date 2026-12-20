import { describe, expect, it } from "vitest";
import { assetUrl } from "../src/kernels/explorers.ts";

describe("asset explorer address", () => {
  it("links a padded token address to its trimmed page", () => {
    expect(assetUrl({ kind: "token", network: "ethereum", address: " 0xabc " })).toBe("https://etherscan.io/token/0xabc");
    expect(assetUrl({ kind: "token", network: "solana", address: " Abcpump " })).toBe("https://pump.fun/coin/Abcpump");
  });

  it("links a blank token address to the explorer root, not an empty token page", () => {
    expect(assetUrl({ kind: "token", network: "ethereum", address: " " })).toBe("https://etherscan.io/");
    expect(assetUrl({ kind: "token", network: "solana", address: "" })).toBe("https://solscan.io/");
    expect(assetUrl({ kind: "native", network: "base", address: "0x0000000000000000000000000000000000000000" })).toBe("https://basescan.org/");
  });
});
