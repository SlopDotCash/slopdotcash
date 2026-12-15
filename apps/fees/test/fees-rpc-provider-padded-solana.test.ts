// spec/fees/diagnostics.md, "A fee diagnostic starts only on protected main, reads the exact active Worker before and after, and writes nothing"
import { describe, expect, it } from "vitest";
import { rpcProviderOf } from "../src/kernels/providerFailure.ts";

describe("rpcProviderOf padded network", () => {
  it("reads a padded Solana tail network as Solana", () => {
    expect(rpcProviderOf(" solana ")).toBe("solana-rpc");
    expect(rpcProviderOf("\tSolana\n")).toBe("solana-rpc");
  });

  it("still classifies unpadded networks as before", () => {
    expect(rpcProviderOf("solana")).toBe("solana-rpc");
    expect(rpcProviderOf("SOLANA")).toBe("solana-rpc");
    expect(rpcProviderOf(" base ")).toBe("evm-rpc");
    expect(rpcProviderOf("solana-mainnet")).toBe("evm-rpc");
  });
});
