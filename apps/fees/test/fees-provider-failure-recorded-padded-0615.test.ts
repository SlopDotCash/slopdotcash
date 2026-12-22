// spec/fees/conversion.md, "Each evaluation records one outcome from the pinned order of checks"
import { describe, expect, it } from "vitest";
import { httpFailureStatus, providerFailureOf, rpcProviderOf, sanitizeProviderFailure } from "../src/kernels/providerFailure.ts";

describe("provider failure recording spelling", () => {
  it("names a padded provider failure the same as an ordinary one", () => {
    expect(sanitizeProviderFailure({ provider: " Solana-RPC ", stage: " RPC-Response ", method: " getbalance ", httpStatus: 429 }))
      .toEqual({ provider: "solana-rpc", stage: "rpc-response", method: "getBalance", httpStatus: 429 });
    expect(httpFailureStatus(" rpc http failure: 429 ")).toBe(429);
    expect(providerFailureOf({ _tag: " RpcUnavailable ", method: " getBalance ", message: " RPC HTTP failure: 429 " }, "solana-rpc"))
      .toEqual({ provider: "solana-rpc", stage: "rpc-response", method: "getBalance", httpStatus: 429 });
    expect(providerFailureOf({ _tag: " RpcMalformed ", method: "getBalance", issue: " Answer is not JSON " }, "solana-rpc"))
      .toEqual({ provider: "solana-rpc", stage: "response-json", method: "getBalance" });
    expect(rpcProviderOf(" Solana-Mainnet ")).toBe("solana-rpc");
  });

  it("still names an ordinary provider failure as before", () => {
    expect(sanitizeProviderFailure({ provider: "jupiter", stage: "rpc-response", method: "quote" }))
      .toEqual({ provider: "jupiter", stage: "rpc-response", method: "quote" });
    expect(sanitizeProviderFailure({ provider: "unknown", stage: "rpc-response" })).toBeUndefined();
    expect(sanitizeProviderFailure({ provider: "jupiter", stage: "rpc-response", method: "secret" }))
      .toEqual({ provider: "jupiter", stage: "rpc-response" });
    expect(httpFailureStatus("RPC HTTP failure: 600")).toBeUndefined();
    expect(rpcProviderOf("base-mainnet")).toBe("evm-rpc");
  });
});
