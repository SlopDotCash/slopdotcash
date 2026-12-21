// spec/fees/diagnostics.md, "A fee diagnostic starts only on protected main, reads the exact active Worker before and after, and writes nothing"
import { describe, expect, it } from "vitest";
import { httpFailureStatus, rpcProviderOf } from "../src/kernels/providerFailure.ts";

describe("provider failure text", () => {
  it("reads padded failure text as its value", () => {
    expect(httpFailureStatus(" RPC HTTP failure: 429 ")).toBe(429);
    expect(httpFailureStatus(" RPC HTTP failure: 600 ")).toBeUndefined();
    expect(rpcProviderOf(" Solana ")).toBe("solana-rpc");
    expect(rpcProviderOf(" base ")).toBe("evm-rpc");
  });
});
