// spec/frontend/views.md, "A project card shows one reward variant per registry policy, and a paid bounty-only program replaces ordinary work on cards"; spec/frontend/projections.md, "Ordinary public payment rows require finalized evidence and a public account"
import { describe, expect, it } from "vitest";
import { assetUrl } from "../src/kernels/explorers.ts";

describe("explorer asset address", () => {
  it("links a blank token address to the explorer instead of an empty token page", () => {
    expect(assetUrl({ kind: "token", network: "base", address: "  " })).toBe("https://basescan.org/");
    expect(assetUrl({ kind: "token", network: "solana", address: "" })).toBe("https://solscan.io/");
  });
  it("still links an ordinary token address to its token page", () => {
    expect(assetUrl({ kind: "token", network: "base", address: "0xabc" })).toBe("https://basescan.org/token/0xabc");
  });
});
