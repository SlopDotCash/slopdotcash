import { describe, expect, it } from "vitest";
import { rpcProviderOf } from "../src/kernels/providerFailure.ts";
describe("rpc provider spelling", () => {
  it("the solana rpc provider reads through surrounding space", () => {
    expect(rpcProviderOf(" Solana ")).toBe("solana-rpc");
    expect(rpcProviderOf("SOLANA")).toBe("solana-rpc");
    expect(rpcProviderOf("base")).toBe("evm-rpc");
  });
});
