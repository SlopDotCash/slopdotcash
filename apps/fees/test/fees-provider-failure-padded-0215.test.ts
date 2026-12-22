// spec/fees/conversion.md, "Each evaluation records one outcome from the pinned order of checks"
import { describe, expect, it } from "vitest";
import { httpFailureStatus, rpcProviderOf, sanitizeProviderFailure } from "../src/kernels/providerFailure.ts";

describe("provider failure recording spelling", () => {
  it("names a padded provider failure the same as an ordinary one", () => {
    expect(sanitizeProviderFailure({ provider: " Solana-RPC ", stage: " Response-JSON ", method: " getBalance ", httpStatus: 503 }))
      .toEqual({ provider: "solana-rpc", stage: "response-json", method: "getBalance", httpStatus: 503 });
    expect(httpFailureStatus(" RPC HTTP failure: 429 ")).toBe(429);
    expect(rpcProviderOf(" Solana ")).toBe("solana-rpc");
  });

  it("still names an ordinary provider failure as before", () => {
    expect(sanitizeProviderFailure({ provider: "solana-rpc", stage: "response-json", method: "getBalance", httpStatus: 503 }))
      .toEqual({ provider: "solana-rpc", stage: "response-json", method: "getBalance", httpStatus: 503 });
    expect(httpFailureStatus("RPC HTTP failure: 429")).toBe(429);
    expect(rpcProviderOf("base")).toBe("evm-rpc");
    expect(sanitizeProviderFailure({ provider: "unknown", stage: "response-json" })).toBeUndefined();
    expect(httpFailureStatus("not-a-failure")).toBeUndefined();
  });
});
