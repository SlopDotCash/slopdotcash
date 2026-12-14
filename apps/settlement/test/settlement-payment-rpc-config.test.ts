// spec/settlement/vaultSnapshots.md, "Only a reviewed registry binding can obtain totals"
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { paymentRpcOf } from "../src/vault/rpc.vibe";

const citation = `spec/settlement/vaultSnapshots.md, "Only a reviewed registry binding can obtain totals"`;

describe("paymentRpcOf", () => {
  it(`refuses a non-URL endpoint and an unnamed genesis pin (${citation})`, async () => {
    const rpc = await Effect.runPromise(paymentRpcOf(JSON.stringify({ "base-mainnet": "https://rpc.example" }), JSON.stringify({ "solana-mainnet": "genesis" })));
    expect(Object.keys(rpc.urls)).toEqual(["base-mainnet"]);
    expect(rpc.genesis).toEqual({ "solana-mainnet": "genesis" });
    await expect(Effect.runPromise(paymentRpcOf(JSON.stringify({ "base-mainnet": "not a url" }), undefined))).rejects.toThrow();
    await expect(Effect.runPromise(paymentRpcOf(undefined, JSON.stringify({ "unknown-net": "genesis" })))).rejects.toThrow();
    await expect(Effect.runPromise(paymentRpcOf(undefined, JSON.stringify({ "solana-mainnet": "" })))).rejects.toThrow();
  });
});
