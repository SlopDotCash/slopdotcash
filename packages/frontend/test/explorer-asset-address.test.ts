// spec/frontend/views.md, "A project card shows one reward variant per registry policy, and a paid bounty-only program replaces ordinary work on cards"
import { describe, expect, it } from "vitest";
import { assetUrl } from "../src/kernels/explorers.ts";

describe("an asset address with padding or no address", () => {
  it("links the trimmed address, and a blank address links the explorer root", () => {
    expect(assetUrl({ kind: "token", network: "ethereum", address: " 0xabc " })).toBe("https://etherscan.io/token/0xabc");
    expect(assetUrl({ kind: "token", network: "solana", address: " Abcpump " })).toBe("https://pump.fun/coin/Abcpump");
    expect(assetUrl({ kind: "token", network: "ethereum", address: "  " })).toBe("https://etherscan.io/");
    expect(assetUrl({ kind: "token", network: "solana", address: "" })).toBe("https://solscan.io/");
  });
});
