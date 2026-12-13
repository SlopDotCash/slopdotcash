import { ed25519 } from "@noble/curves/ed25519.js";
import { base58 } from "@scure/base";
import { Effect, Layer, Redacted } from "effect";
import { afterEach, describe, expect, it } from "vitest";
import { type Blockhash, type Message, SYSTEM_PROGRAM, SolanaRpc, addressOf, base64Encode, encodeMessage, encodeTransaction, solanaRpc } from "../src/chain/solana.vibe";
import { outbound } from "../src/http.vibe";
import { createRpcEmulator, type RpcEmulator } from "../src/testing/emulate/rpc.ts";
import { startStandaloneEmulator } from "../src/testing/emulate/serve.ts";

const mainnetGenesis = "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d";

function signedTransfer(): { readonly wire: Uint8Array; readonly signature: Uint8Array } {
  const secret = new Uint8Array(32).fill(7);
  const from = addressOf(ed25519.getPublicKey(secret));
  const to = addressOf(new Uint8Array(32).fill(9));
  if (from === undefined || to === undefined) throw new Error("test keys did not encode");
  const message: Message = {
    version: "legacy",
    header: { requiredSignatures: 1, readonlySigned: 0, readonlyUnsigned: 1 },
    accountKeys: [from, to, SYSTEM_PROGRAM],
    recentBlockhash: base58.encode(new Uint8Array(32).fill(3)) as Blockhash,
    instructions: [{ programIndex: 2, accounts: [0, 1], data: Uint8Array.from([2, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0]) }],
  };
  const bytes = encodeMessage(message);
  if (bytes === undefined) throw new Error("test message did not encode");
  const signature = ed25519.sign(bytes, secret);
  const wire = encodeTransaction({ signatures: [signature], message });
  if (wire === undefined) throw new Error("test transaction did not encode");
  return { wire, signature };
}

describe("RPC emulator Solana sendTransaction", () => {
  let emulator: RpcEmulator | undefined;

  afterEach(async () => {
    await emulator?.stop();
    emulator = undefined;
  });

  it('answers the transaction\'s first signature in base-58, so the platform Solana client accepts the broadcast it recorded (spec/fees/submissionFeeSends.md, "A signed send is recorded before broadcast and one send per network is in flight")', async () => {
    const { wire, signature } = signedTransfer();
    emulator = await createRpcEmulator();
    const layer = Layer.provide(solanaRpc({ urls: Redacted.make([`${emulator.origin}/solana/mainnet-beta`]), genesis: mainnetGenesis }), outbound);
    const sent = await Effect.runPromise(Effect.result(Effect.provide(Effect.gen(function* () {
      const rpc = yield* SolanaRpc;
      return yield* rpc.sendRaw(wire, { skipPreflight: true, maxRetries: 0 });
    }), layer)));
    expect(sent).toMatchObject({ _tag: "Success", success: base58.encode(signature) });
    expect(emulator.getState().solana["mainnet-beta"].sentTransactions).toEqual([base64Encode(wire)]);

    const send = async (params: readonly unknown[]) => {
      const res = await fetch(`${emulator?.origin}/solana/mainnet-beta`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "sendTransaction", params }),
      });
      return (await res.json()) as { readonly result?: unknown; readonly error?: { readonly code: number } };
    };
    expect((await send([base58.encode(wire)])).result).toBe(base58.encode(signature));
    expect((await send(["bm90IGEgdHJhbnNhY3Rpb24=", { encoding: "base64" }])).error?.code).toBe(-32602);
    expect(emulator.getState().solana["mainnet-beta"].sentTransactions).toEqual([base64Encode(wire), base58.encode(wire)]);
  });

  it('refuses a send whose config is not an object or names an encoding other than base58 or base64, and records nothing (spec/fees/submissionFeeSends.md, "A signed send is recorded before broadcast and one send per network is in flight")', async () => {
    const { wire, signature } = signedTransfer();
    emulator = await createRpcEmulator();
    const origin = emulator.origin;
    const send = async (params: readonly unknown[]) => {
      const res = await fetch(`${origin}/solana/mainnet-beta`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 3, method: "sendTransaction", params }),
      });
      return (await res.json()) as { readonly result?: unknown; readonly error?: { readonly code: number } };
    };
    const encoded = base58.encode(wire);
    for (const config of [{ encoding: "hex" }, { encoding: "base64+zstd" }, { encoding: 123 }, "base64", 7, [{ encoding: "base58" }]]) {
      expect({ config, answer: await send([encoded, config]) }).toMatchObject({ config, answer: { error: { code: -32602 } } });
    }
    expect(emulator.getState().solana["mainnet-beta"].sentTransactions).toEqual([]);

    expect((await send([encoded])).result).toBe(base58.encode(signature));
    expect((await send([encoded, { encoding: "base58" }])).result).toBe(base58.encode(signature));
    expect((await send([encoded, { skipPreflight: true }])).result).toBe(base58.encode(signature));
    expect((await send([encoded, null])).result).toBe(base58.encode(signature));
    expect((await send([encoded, { encoding: null }])).result).toBe(base58.encode(signature));
    expect((await send([base64Encode(wire), { encoding: "base64" }])).result).toBe(base58.encode(signature));
    expect(emulator.getState().solana["mainnet-beta"].sentTransactions).toEqual([encoded, encoded, encoded, encoded, encoded, base64Encode(wire)]);
  });
});

describe("standalone emulator raw provider replies", () => {
  it('keeps the headers of a scripted raw reply, so a retry-after can be rehearsed (spec/slopbot/review.md, "Each call is recorded free, and only a Surplus spending denial blocks the route")', async () => {
    const service = (await startStandaloneEmulator({ service: "orbio" })) as unknown as { readonly origin: string; stop(): Promise<void> };
    try {
      const scripted = await fetch(`${service.origin}/__control/reply`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ raw: { status: 429, headers: { "retry-after": "7" }, body: { error: "slow down" } } }),
      });
      expect(scripted.status).toBe(200);
      const answer = await fetch(`${service.origin}/v1/messages`, {
        method: "POST",
        headers: { authorization: "Bearer key", "content-type": "application/json" },
        body: JSON.stringify({ model: "model", max_tokens: 10, messages: [{ role: "user", content: "hi" }] }),
      });
      expect(answer.status).toBe(429);
      expect(answer.headers.get("retry-after")).toBe("7");
    } finally {
      await service.stop();
    }
  });
});
