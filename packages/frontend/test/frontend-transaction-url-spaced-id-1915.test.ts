// spec/frontend/projections.md, "Ordinary public payment rows require finalized evidence and a public account"
import { describe, expect, it } from "vitest";
import { transactionUrl } from "../src/kernels/explorers.ts";
describe("transaction url spaced id", () => {
  it("links no explorer for an id with internal whitespace", () => {
    expect(transactionUrl("base-mainnet", "0xab cd")).toBeUndefined();
    expect(transactionUrl("solana-mainnet", "5 sig")).toBeUndefined();
    expect(transactionUrl("ethereum", "0xab\tcd")).toBeUndefined();
  });
  it("still links an ordinary id as before", () => {
    expect(transactionUrl("base-mainnet", "0xab")).toBe("https://basescan.org/tx/0xab");
    expect(transactionUrl("base-mainnet", " 0xab ")).toBe("https://basescan.org/tx/0xab");
    expect(transactionUrl("solana-devnet", "5sig")).toBe("https://explorer.solana.com/tx/5sig?cluster=devnet");
    expect(transactionUrl("base-mainnet", "   ")).toBeUndefined();
  });
});
