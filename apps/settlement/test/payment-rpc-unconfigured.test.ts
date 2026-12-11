// spec/settlement/vaultSnapshots.md, "Only a reviewed registry binding can obtain totals"
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { paymentRpcOf } from "../src/vault/rpc.vibe";

describe("paymentRpcOf", () => {
  it("treats an unconfigured PAYMENT_RPC_URLS as no RPC URLs, like an unconfigured genesis pin", async () => {
    const rpc = await Effect.runPromise(paymentRpcOf(undefined, undefined));
    expect(rpc.urls).toEqual({});
    expect(rpc.genesis).toEqual({});
  });

  it("still reads a configured URL map and refuses a malformed one", async () => {
    const rpc = await Effect.runPromise(paymentRpcOf(JSON.stringify({ "base-mainnet": "https://rpc.example" }), undefined));
    expect(Object.keys(rpc.urls)).toEqual(["base-mainnet"]);
    await expect(Effect.runPromise(paymentRpcOf("not json", undefined))).rejects.toThrow();
    await expect(Effect.runPromise(paymentRpcOf(JSON.stringify({ "base-mainnet": "" }), undefined))).rejects.toThrow();
  });
});
