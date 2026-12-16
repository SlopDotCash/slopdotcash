// spec/settlement/ownerTransactions.md, "A request is reviewed against current authority and becomes a fixed plan"
import { describe, expect, it } from "vitest";
import { evmChainIdOf } from "../src/wallets/owner/commitmentCalls.ts";
describe("evm chain id unreadable", () => {
  it("a chain id naming no whole chain reads as zero, not a throw", () => {
    expect(evmChainIdOf(1.5)).toBe(0n);
    expect(evmChainIdOf(Number.NaN)).toBe(0n);
    expect(evmChainIdOf(-1)).toBe(0n);
  });
  it("a whole chain id still reads", () => {
    expect(evmChainIdOf(8453)).toBe(8453n);
  });
});
