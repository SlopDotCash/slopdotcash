// spec/frontend/walletConsent.md, "The prepared and signed bytes must equal the server's message before posting"
import { describe, expect, it } from "vitest";
import { evmChainIdOf } from "../src/wallets/core/bindingPlan.ts";

describe("EVM chain network recording spelling", () => {
  it("reads a padded or differently-cased network the same as an ordinary one", () => {
    expect(evmChainIdOf(" Base-Mainnet ")).toBe(8453n);
    expect(evmChainIdOf("ETHEREUM")).toBe(1n);
    expect(evmChainIdOf("base-mainnet")).toBe(8453n);
  });

  it("still reads a Solana or unrecognized network as no EVM chain", () => {
    expect(evmChainIdOf("solana-mainnet")).toBeUndefined();
    expect(evmChainIdOf("nowhere")).toBeUndefined();
    expect(evmChainIdOf("")).toBeUndefined();
  });
});
