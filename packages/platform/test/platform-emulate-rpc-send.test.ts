import { Effect, Layer, Redacted } from "effect";
import { keccak256 } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { afterEach, describe, expect, it } from "vitest";
import { EvmRpc, evmRpc } from "../src/chain/evm.vibe";
import { outbound } from "../src/http.vibe";
import { atprotoDefaults, createAtprotoEmulator } from "../src/testing/emulate/atproto.ts";
import { createRpcEmulator, type RpcEmulator } from "../src/testing/emulate/rpc.ts";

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

describe("atproto emulator pushed authorization requests", () => {
  it('gives two pushed authorization requests two different request_uri values (spec/backend/blueskyReply.md, "An account is found from its handle, and only one whose data server names a single authorization server is signed in")', async () => {
    const emulator = await createAtprotoEmulator();
    try {
      const header = Buffer.from(JSON.stringify({ typ: "dpop+jwt", alg: "ES256" })).toString("base64url");
      const payload = Buffer.from(JSON.stringify({ nonce: atprotoDefaults.authNonce })).toString("base64url");
      const push = async () => {
        const response = await fetch(`${emulator.origin}/oauth/par`, {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded", "x-emulate-host": "bsky.social", dpop: `${header}.${payload}.sig` },
          body: "client_id=https://slop.cash/client-metadata.json",
        });
        expect(response.status).toBe(201);
        return ((await response.json()) as { readonly request_uri: string }).request_uri;
      };
      const first = await push();
      const second = await push();
      expect(first).toBe("urn:ietf:params:oauth:request_uri:req-1");
      expect(second).toBe("urn:ietf:params:oauth:request_uri:req-2");
    } finally {
      await emulator.stop();
    }
  });
});
