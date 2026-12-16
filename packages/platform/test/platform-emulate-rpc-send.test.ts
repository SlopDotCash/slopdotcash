import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { Effect, Layer, Redacted } from "effect";
import { keccak256 } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { afterEach, describe, expect, it } from "vitest";
import { EvmRpc, evmRpc } from "../src/chain/evm.vibe";
import { outbound } from "../src/http.vibe";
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

describe("EVM client eth_sendRawTransaction", () => {
  it('returns an answered hash that is the keccak-256 hash of the signed bytes, refuses a different answered hash, and never sends bytes that are not non-empty hex data (spec/fees/submissionFeeSends.md, "A signed send is recorded before broadcast and one send per network is in flight")', async () => {
    const raw = await signer.signTransaction({ chainId: 8453, type: "eip1559", to: "0x00000000000000000000000000000000000000aa", value: 1n, nonce: 0, gas: 21_000n, maxFeePerGas: 2_000_000_000n, maxPriorityFeePerGas: 1_000_000_000n });
    const sends: Array<unknown> = [];
    let answered: string = `0x${"11".repeat(32)}`;
    const server = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (chunk: Buffer) => chunks.push(chunk));
      req.on("end", () => {
        const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as { readonly id: number; readonly method: string; readonly params?: ReadonlyArray<unknown> };
        res.writeHead(200, { "content-type": "application/json" });
        if (body.method === "eth_sendRawTransaction") {
          sends.push(body.params?.[0]);
          res.end(JSON.stringify({ jsonrpc: "2.0", id: body.id, result: answered }));
          return;
        }
        res.end(JSON.stringify({ jsonrpc: "2.0", id: body.id, result: "0x2105" }));
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    try {
      const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      const layer = Layer.provide(evmRpc({ urls: Redacted.make([origin]), chainId: 8453n }), outbound);
      const attempt = (bytes: `0x${string}`) => Effect.runPromise(Effect.result(Effect.provide(Effect.gen(function* () {
        const rpc = yield* EvmRpc;
        return yield* rpc.sendRaw(bytes);
      }), layer)));
      expect(await attempt(raw)).toMatchObject({
        _tag: "Failure",
        failure: { _tag: "RpcMalformed", method: "eth_sendRawTransaction", issue: "answered hash differs from the hash of the signed bytes" },
      });
      expect(sends).toEqual([raw]);
      answered = keccak256(raw);
      expect(await attempt(raw)).toMatchObject({ _tag: "Success", success: keccak256(raw) });
      expect(sends).toEqual([raw, raw]);
      for (const bytes of ["0x", "0x0"] as const) {
        expect(await attempt(bytes)).toMatchObject({
          _tag: "Failure",
          failure: { _tag: "RpcMalformed", method: "eth_sendRawTransaction", issue: "bytes are not non-empty hex data" },
        });
      }
      expect(sends).toEqual([raw, raw]);
    } finally {
      await new Promise<void>((resolve, reject) => server.close((error) => (error === undefined || error === null ? resolve() : reject(error))));
    }
  });
});
