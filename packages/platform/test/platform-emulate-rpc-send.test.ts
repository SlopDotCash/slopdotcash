import { Effect, Layer, Redacted } from "effect";
import { keccak256 } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { afterEach, describe, expect, it } from "vitest";
import { EvmRpc, evmRpc } from "../src/chain/evm.vibe";
import { outbound } from "../src/http.vibe";
import { createRpcEmulator, type RpcEmulator } from "../src/testing/emulate/rpc.ts";
import { providerFake } from "../src/testing/providers.ts";
import { asFetch } from "../src/testing/quotes.ts";

const signer = privateKeyToAccount("0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80");

describe("RPC emulator eth_sendRawTransaction", () => {
  let emulator: RpcEmulator | undefined;

  afterEach(async () => {
    await emulator?.stop();
    emulator = undefined;
  });

  it('answers the keccak-256 hash of the raw bytes, so the platform EVM client\'s broadcast matches the hash recorded before it (spec/fees/submissionFeeSends.md, "A signed send is recorded before broadcast and one send per network is in flight")', async () => {
    const raw = await signer.signTransaction({ chainId: 8453, type: "eip1559", to: "0x00000000000000000000000000000000000000aa", value: 1n, nonce: 0, gas: 21_000n, maxFeePerGas: 2_000_000_000n, maxPriorityFeePerGas: 1_000_000_000n });
    emulator = await createRpcEmulator();
    const layer = Layer.provide(evmRpc({ urls: Redacted.make([`${emulator.origin}/evm/base`]), chainId: 8453n }), outbound);
    const sent = await Effect.runPromise(Effect.provide(Effect.gen(function* () {
      const rpc = yield* EvmRpc;
      return yield* rpc.sendRaw(raw);
    }), layer));
    expect(sent).toBe(keccak256(raw));
    expect(emulator.getState().evm.base.sentTransactions).toEqual([raw]);

    const empty = await fetch(`${emulator.origin}/evm/base`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "eth_sendRawTransaction", params: ["0x"] }),
    });
    expect(((await empty.json()) as { readonly error?: { readonly code: number } }).error?.code).toBe(-32602);
    expect(emulator.getState().evm.base.sentTransactions).toEqual([raw]);
  });
});

describe("provider fake authorization recording", () => {
  it('records the key when the bearer scheme is lowercase, as HTTP auth schemes are case-insensitive (spec/slopbot/review.md, "Each call is recorded free, and only a Surplus spending denial blocks the route")', async () => {
    const fake = providerFake();
    fake.reply(() => true, { text: "ok" });
    const answer = await asFetch(fake.handler)("https://api.orbio.so/v1/messages", {
      method: "POST",
      headers: { authorization: "bearer secret-key", "content-type": "application/json" },
      body: JSON.stringify({ model: "model", max_tokens: 10, messages: [{ role: "user", content: "hi" }] }),
    });
    expect(answer.status).toBe(200);
    expect(fake.calls[0]?.key).toBe("secret-key");
  });

  it("records no key from a whitespace-only bearer value, and trims space after a real key", async () => {
    const fake = providerFake();
    fake.reply(() => true, { text: "ok" });
    const send = (headers: Record<string, string>) =>
      asFetch(fake.handler)("https://api.orbio.so/v1/messages", {
        method: "POST",
        headers: { ...headers, "content-type": "application/json" },
        body: JSON.stringify({ model: "model", max_tokens: 10, messages: [{ role: "user", content: "hi" }] }),
      });
    await send({ authorization: "BEARER\tsecret-key" });
    await send({ authorization: "Bearer   ", "x-api-key": "fallback-key" });
    await send({ authorization: "Bearer secret-key  " });
    expect(fake.calls.map((call) => call.key)).toEqual(["secret-key", "fallback-key", "secret-key"]);
  });
});
