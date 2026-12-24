import { describe, expect, it } from "vitest";
import { evmChainIdOf } from "../src/wallets/core/bindingPlan.ts";

describe("a binding network recorded with underscores", () => {
  it("still names its EVM chain", () => {
    expect(evmChainIdOf("base_mainnet")).toBe(8453n);
    expect(evmChainIdOf("Base Mainnet")).toBe(8453n);
    expect(evmChainIdOf("base-mainnet")).toBe(8453n);
  });
  it("still names no EVM chain for another network", () => {
    expect(evmChainIdOf("solana_mainnet")).toBeUndefined();
    expect(evmChainIdOf("nowhere_mainnet")).toBeUndefined();
  });
});
