// spec/frontend/views.md, "A project card shows one reward variant per registry policy, and a paid bounty-only program replaces ordinary work on cards"; spec/frontend/projections.md, "Ordinary public payment rows require finalized evidence and a public account"
import { describe, expect, it } from "vitest";
import { transactionUrl } from "../src/kernels/explorers.ts";

describe("transactionUrl", () => {
  it("links a transaction on a network named with capitals or padding", () => {
    expect(transactionUrl("BASE-MAINNET", "0xabc")).toBe("https://basescan.org/tx/0xabc");
    expect(transactionUrl(" solana-devnet ", "sig")).toBe("https://explorer.solana.com/tx/sig?cluster=devnet");
  });

  it("still returns no link for an unknown network or a blank id", () => {
    expect(transactionUrl("base-mainnet", "0xabc")).toBe("https://basescan.org/tx/0xabc");
    expect(transactionUrl("unknown", "0xabc")).toBeUndefined();
    expect(transactionUrl("base-mainnet", "  ")).toBeUndefined();
  });
});
