// spec/fees/diagnostics.md, "A fee diagnostic starts only on protected main, reads the exact active Worker before and after, and writes nothing"
import { describe, expect, it } from "vitest";
import { httpFailureStatus, noteProviderFailure, providerErrorLog, providerFailureOf, rpcProviderOf } from "../src/kernels/providerFailure.ts";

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

  it("keeps the Solana claim and status methods the fee tail already names, and still drops an unlisted method", () => {
    for (const method of ["getGenesisHash", "getBlockHeight", "getSignatureStatuses", "getSignaturesForAddress", "getTransaction", "getBlock", "sendTransaction"]) {
      expect(providerFailureOf({ _tag: "RpcUnavailable", method, message: "RPC HTTP failure: 429" }, "solana-rpc")).toEqual({
        provider: "solana-rpc",
        stage: "rpc-response",
        method,
        httpStatus: 429,
      });
    }
    expect(providerFailureOf({ _tag: "RpcUnavailable", method: "getSecretStuff", message: "RPC HTTP failure: 429" }, "solana-rpc")).toEqual({
      provider: "solana-rpc",
      stage: "rpc-response",
      httpStatus: 429,
    });
  });
  it("keeps the EVM identity, balance and status methods fees itself calls, and still drops an unlisted method", () => {
    for (const method of ["eth_chainId", "eth_getBalance", "eth_getTransactionByHash"]) {
      expect(providerFailureOf({ _tag: "RpcUnavailable", method, message: "RPC HTTP failure: 401" }, "evm-rpc")).toEqual({
        provider: "evm-rpc",
        stage: "rpc-response",
        method,
        httpStatus: 401,
      });
    }
    expect(providerFailureOf({ _tag: "RpcUnavailable", method: "eth_getLogs", message: "RPC HTTP failure: 401" }, "evm-rpc")).toEqual({
      provider: "evm-rpc",
      stage: "rpc-response",
      httpStatus: 401,
    });
  });

  it("keeps the Solana claim accrual slot read in provider-failure diagnostics", () => {
    expect(providerFailureOf({ _tag: "RpcUnavailable", method: "getSlot", message: "RPC HTTP failure: 429" }, "solana-rpc")).toEqual({
      provider: "solana-rpc",
      stage: "rpc-response",
      method: "getSlot",
      httpStatus: 429,
    });
  });
  it("labels a noted HTTP failure by its status, not as an unparseable response", () => {
    const noted = (provider: "jupiter" | "kyberswap", method: string, httpStatus: number) =>
      providerErrorLog(noteProviderFailure(new Error("x"), { provider, stage: "response-json", method, httpStatus }), "solana-rpc", "fallback").error;
    expect(noted("jupiter", "quote", 429)).toBe("HTTP 429");
    expect(noted("jupiter", "quote", 408)).toBe("HTTP 408");
    expect(noted("jupiter", "quote", 200)).toBe("unparseable response");
    expect(noted("kyberswap", "routes", 403)).toBe("HTTP 403");
    expect(noted("kyberswap", "routes", 200)).toBe("unparseable response");
    expect(providerErrorLog({ _tag: "RpcMalformed", method: "getBalance", issue: "answer is not JSON" }, "solana-rpc", "fallback").error).toBe("unparseable response");
  });
});
