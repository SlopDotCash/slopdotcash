// spec/fees/conversion.md, "Each evaluation records one outcome from the pinned order of checks"
import { describe, expect, it } from "vitest";
import { rpcProviderOf } from "../src/kernels/providerFailure.ts";

describe("rpc provider classification", () => {
  it("classifies Solana network names as the Solana RPC provider", () => {
    expect(rpcProviderOf("solana")).toBe("solana-rpc");
    expect(rpcProviderOf("solana-mainnet")).toBe("solana-rpc");
    expect(rpcProviderOf(" Solana-Devnet ")).toBe("solana-rpc");
    expect(rpcProviderOf("base-mainnet")).toBe("evm-rpc");
    expect(rpcProviderOf("robinhood")).toBe("evm-rpc");
  });
});
