// spec/fees/conversion.md, "Each evaluation records one outcome from the pinned order of checks"
import { describe, expect, it } from "vitest";
import { httpFailureStatus, providerFailureOf, rpcProviderOf, sanitizeProviderFailure } from "../src/kernels/providerFailure.ts";

describe("provider failure recording spelling", () => {
  it("names a padded provider failure the same as an ordinary one", () => {
    expect(sanitizeProviderFailure({ provider: " EVM-RPC ", stage: " RPC-Response ", method: " eth_call ", httpStatus: 403 }))
      .toEqual({ provider: "evm-rpc", stage: "rpc-response", method: "eth_call", httpStatus: 403 });
    expect(httpFailureStatus(" rpc http failure: 503 ")).toBe(503);
    expect(providerFailureOf({ _tag: " RpcUnavailable ", method: " eth_call ", message: " RPC HTTP failure: 403 " }, " EVM-RPC " as never))
      .toEqual({ provider: "evm-rpc", stage: "rpc-response", method: "eth_call", httpStatus: 403 });
    expect(providerFailureOf({ _tag: " RpcMalformed ", method: " getSlot ", issue: " Answer is not JSON " }, "solana-rpc"))
      .toEqual({ provider: "solana-rpc", stage: "response-json", method: "getSlot" });
    expect(rpcProviderOf(" Solana ")).toBe("solana-rpc");
  });

  it("still names an ordinary provider failure as before", () => {
    expect(sanitizeProviderFailure({ provider: "evm-rpc", stage: "rpc-response", method: "eth_call", httpStatus: 403 }))
      .toEqual({ provider: "evm-rpc", stage: "rpc-response", method: "eth_call", httpStatus: 403 });
    expect(sanitizeProviderFailure({ provider: "unknown", stage: "rpc-response" })).toBeUndefined();
    expect(httpFailureStatus("RPC HTTP failure: 99")).toBeUndefined();
    expect(rpcProviderOf("base")).toBe("evm-rpc");
  });
});
