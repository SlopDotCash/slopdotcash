// spec/fees/diagnostics.md, "A fee diagnostic starts only on protected main, reads the exact active Worker before and after, and writes nothing"
import { describe, expect, it } from "vitest";
import { providerErrorLog, providerFailureOf } from "../src/kernels/providerFailure.ts";

describe("provider failure response-json stage", () => {
  it("keeps an EVM RPC answer that is not JSON, like a Solana one", () => {
    const error = { _tag: "RpcMalformed", method: "eth_call", issue: "answer is not JSON" };
    expect(providerFailureOf(error, "evm-rpc")).toEqual({
      provider: "evm-rpc",
      stage: "response-json",
      method: "eth_call",
    });
    expect(providerErrorLog(error, "evm-rpc", "RpcMalformed")).toEqual({
      error: "unparseable response",
      providerFailure: { provider: "evm-rpc", stage: "response-json", method: "eth_call" },
    });
    expect(
      providerFailureOf({ _tag: "RpcMalformed", method: "getBalance", issue: "answer is not JSON" }, "solana-rpc"),
    ).toEqual({ provider: "solana-rpc", stage: "response-json", method: "getBalance" });
  });

  it("still drops other malformed-answer issues and unlisted methods", () => {
    expect(
      providerFailureOf({ _tag: "RpcMalformed", method: "eth_call", issue: "answer has no result" }, "evm-rpc"),
    ).toBeUndefined();
    expect(
      providerFailureOf({ _tag: "RpcMalformed", method: "eth_getLogs", issue: "answer is not JSON" }, "evm-rpc"),
    ).toEqual({ provider: "evm-rpc", stage: "response-json" });
  });
});
