// spec/frontend/projections.md, "Ordinary public payment rows require finalized evidence and a public account"
import { describe, expect, it } from "vitest";
import { transactionUrl } from "../src/kernels/explorers.ts";

describe("transaction explorer link", () => {
  it(`an id made only of invisible characters names no transaction and gets no link (spec/frontend/projections.md, "Ordinary public payment rows require finalized evidence and a public account")`, () => {
    expect(transactionUrl("base-mainnet", "\u0001\u0002\u007f")).toBeUndefined();
    expect(transactionUrl("base-mainnet", "\u200b\ufeff")).toBeUndefined();
    expect(transactionUrl("base-mainnet", "\u034f")).toBeUndefined();
    expect(transactionUrl("base-mainnet", "\ufe00")).toBeUndefined();
    expect(transactionUrl("solana-mainnet", " \u0001 ")).toBeUndefined();
    expect(transactionUrl("base-mainnet", " 0xab ")).toBe("https://basescan.org/tx/0xab");
    expect(transactionUrl("solana-devnet", "5sig")).toBe("https://explorer.solana.com/tx/5sig?cluster=devnet");
  });
});
