import { Effect, Layer, Redacted } from "effect";
import { afterEach, describe, expect, it } from "vitest";
import { EvmRpc, evmRpc } from "../src/chain/evm.vibe";
import { outbound } from "../src/http.vibe";
import { createRpcEmulator, type RpcEmulator } from "../src/testing/emulate/rpc.ts";
import { flipByte } from "../src/testing/frozen.ts";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

describe("RPC emulator eth_getBlockByNumber", () => {
  let emulator: RpcEmulator | undefined;

  afterEach(async () => {
    await emulator?.stop();
    emulator = undefined;
  });

  it('answers the block asked for, and null past the head, so the platform EVM client reads an older block by number (spec/fees/submissionFeeSends.md, "A signed send is recorded before broadcast and one send per network is in flight")', async () => {
    emulator = await createRpcEmulator();
    const layer = Layer.provide(evmRpc({ urls: Redacted.make([`${emulator.origin}/evm/base`]), chainId: 8453n }), outbound);
    const read = await Effect.runPromise(Effect.result(Effect.provide(Effect.gen(function* () {
      const rpc = yield* EvmRpc;
      const head = yield* rpc.head("latest");
      const older = yield* rpc.blockByNumber(head.number - 1n);
      const ahead = yield* rpc.blockByNumber(head.number + 1n);
      return { head, older, ahead };
    }), layer)));
    if (read._tag !== "Success") throw new Error(JSON.stringify(read));
    const { head, older, ahead } = read.success;
    expect(head.number).toBe(0x1000n);
    expect(older?.number).toBe(0xfffn);
    expect(older?.hash).toBe(head.parentHash);
    expect(older?.hash).not.toBe(head.hash);
    expect(ahead).toBeUndefined();

    const padded = await fetch(`${emulator.origin}/evm/base`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "eth_getBlockByNumber", params: ["0x0fff", false] }),
    });
    expect(((await padded.json()) as { readonly error?: { readonly code: number } }).error?.code).toBe(-32602);
  });

  it('refuses a request whose hydrated-transactions flag is missing or not a boolean, and answers false and true alike (spec/fees/submissionFeeSends.md, "A signed send is recorded before broadcast and one send per network is in flight")', async () => {
    emulator = await createRpcEmulator();
    const origin = emulator.origin;
    const read = async (params: readonly unknown[]) => {
      const res = await fetch(`${origin}/evm/base`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 3, method: "eth_getBlockByNumber", params }),
      });
      return (await res.json()) as { readonly result?: { readonly number: string; readonly transactions: readonly unknown[] } | null; readonly error?: { readonly code: number } };
    };
    for (const params of [["0xfff"], ["0xfff", "false"], ["0xfff", 0], ["0xfff", null], ["latest", {}]]) {
      expect({ params, answer: await read(params) }).toMatchObject({ params, answer: { error: { code: -32602 } } });
    }
    const brief = await read(["0xfff", false]);
    const hydrated = await read(["0xfff", true]);
    expect(brief.result).toMatchObject({ number: "0xfff", transactions: [] });
    expect(hydrated.result).toEqual(brief.result);
  });
});

describe("flipByte offsets (spec/operations/release.md, \"Every required check binds the same source and built artifact\") (run275)", () => {
  it("a negative offset flips from the end, and an empty file is refused", () => {
    const dir = mkdtempSync(join(tmpdir(), "slop-flip-byte-"));
    try {
      const file = join(dir, "bytes.bin");
      writeFileSync(file, Buffer.from([1, 2, 3]));
      flipByte(file, -1);
      expect([...readFileSync(file)]).toEqual([1, 2, 2]);
      flipByte(file, 4);
      expect([...readFileSync(file)]).toEqual([1, 3, 2]);
      const empty = join(dir, "empty.bin");
      writeFileSync(empty, Buffer.alloc(0));
      expect(() => flipByte(empty, 0)).toThrow(/empty/);
      expect(() => flipByte(file, 1.5)).toThrow(/integer/);
      expect(() => flipByte(file, Number.NaN)).toThrow(/integer/);
      expect([...readFileSync(file)]).toEqual([1, 3, 2]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
