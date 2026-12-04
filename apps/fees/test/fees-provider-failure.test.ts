// spec/fees/diagnostics.md, "A fee diagnostic starts only on protected main, reads the exact active Worker before and after, and writes nothing"
import { describe, expect, it } from "vitest";
import { httpFailureStatus, providerFailureOf, rpcProviderOf } from "../src/kernels/providerFailure.ts";

describe("providerFailure network normalization and HTTP status bounds", () => {
  it("classifies Solana case-insensitively in rpcProviderOf", () => {
    expect(rpcProviderOf("Solana")).toBe("solana-rpc");
    expect(rpcProviderOf("solana")).toBe("solana-rpc");
    expect(rpcProviderOf("SOLANA")).toBe("solana-rpc");
    expect(rpcProviderOf("base")).toBe("evm-rpc");
    expect(rpcProviderOf("Base")).toBe("evm-rpc");
  });

  it("extracts Solana RPC diagnostics when rpcProviderOf receives lowercase tail network", () => {
    const provider = rpcProviderOf("solana");
    const failure = providerFailureOf(
      { _tag: "RpcMalformed", method: "getBalance", issue: "answer is not JSON" },
      provider,
    );
    expect(failure).toEqual({ provider: "solana-rpc", stage: "response-json", method: "getBalance" });
  });

  it("accepts valid HTTP status codes (100..599) and rejects out-of-range 3-digit numbers", () => {
    expect(httpFailureStatus("RPC HTTP failure: 429")).toBe(429);
    expect(httpFailureStatus("RPC HTTP failure: 100")).toBe(100);
    expect(httpFailureStatus("RPC HTTP failure: 599")).toBe(599);
    expect(httpFailureStatus("RPC HTTP failure: 000")).toBeUndefined();
    expect(httpFailureStatus("RPC HTTP failure: 099")).toBeUndefined();
    expect(httpFailureStatus("RPC HTTP failure: 600")).toBeUndefined();
    expect(httpFailureStatus("RPC HTTP failure: 999")).toBeUndefined();
  });
});
