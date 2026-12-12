import { afterEach, describe, expect, it } from "vitest";
import { createRpcEmulator, type RpcEmulator } from "../src/testing/emulate/rpc.ts";

interface RpcAnswer {
  readonly jsonrpc?: string;
  readonly id?: unknown;
  readonly result?: unknown;
  readonly error?: { readonly code: number; readonly message: string };
}

describe("RPC emulator JSON-RPC envelope", () => {
  let emulator: RpcEmulator | undefined;

  afterEach(async () => {
    await emulator?.stop();
    emulator = undefined;
  });

  it("refuses a malformed envelope without dispatching, answers notifications with silence, and shapes batch replies the way a node does (spec/fees/submissionFeeSends.md, \"A signed send is recorded before broadcast and one send per network is in flight\")", async () => {
    emulator = await createRpcEmulator();
    const origin = emulator.origin;
    const post = async (path: string, body: string) => {
      const res = await fetch(`${origin}${path}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body,
      });
      const text = await res.text();
      return { status: res.status, text, json: text === "" ? undefined : (JSON.parse(text) as RpcAnswer | RpcAnswer[]) };
    };
    const evm = (body: unknown) => post("/evm/base", JSON.stringify(body));
    const sent = () => emulator?.getState().evm.base.sentTransactions;
    const raw = "0xdeadbeef";

    // A well-formed call still answers, echoing string and null ids alike.
    expect((await evm({ jsonrpc: "2.0", id: "abc", method: "eth_chainId", params: [] })).json)
      .toMatchObject({ jsonrpc: "2.0", id: "abc", result: "0x2105" });
    expect((await evm({ jsonrpc: "2.0", id: null, method: "eth_chainId" })).json)
      .toMatchObject({ id: null, result: "0x2105" });

    // Missing or wrong version, a non-string method, a boolean/object/array
    // id, and primitive params are Invalid Request and never dispatch: the
    // raw send below must not be recorded for any of them.
    for (const body of [
      { id: 1, method: "eth_sendRawTransaction", params: [raw] },
      { jsonrpc: "1.0", id: 1, method: "eth_sendRawTransaction", params: [raw] },
      { jsonrpc: "2.0", id: 1, method: 7, params: [raw] },
      { jsonrpc: "2.0", id: true, method: "eth_sendRawTransaction", params: [raw] },
      { jsonrpc: "2.0", id: { n: 1 }, method: "eth_sendRawTransaction", params: [raw] },
      { jsonrpc: "2.0", id: [1], method: "eth_sendRawTransaction", params: [raw] },
      { jsonrpc: "2.0", id: 1, method: "eth_sendRawTransaction", params: raw },
      { jsonrpc: "2.0", id: 1, method: "eth_sendRawTransaction", params: null },
    ]) {
      const answer = await evm(body);
      expect({ body, answer: answer.json }).toMatchObject({ answer: { error: { code: -32600 } } });
    }
    expect(sent()).toEqual([]);

    // Named params are structured but these methods are positional: Invalid
    // params, not a silently defaulted balance.
    expect((await evm({ jsonrpc: "2.0", id: 2, method: "eth_getBalance", params: { address: "0x00000000000000000000000000000000000000aa" } })).json)
      .toMatchObject({ id: 2, error: { code: -32602 } });

    // A notification is executed but never answered, even when it fails.
    const notified = await evm({ jsonrpc: "2.0", method: "eth_sendRawTransaction", params: [raw] });
    expect(notified).toMatchObject({ status: 204, text: "" });
    expect(sent()).toEqual([raw]);
    expect(await evm({ jsonrpc: "2.0", method: "eth_noSuchMethod", params: [] })).toMatchObject({ status: 204, text: "" });
    expect(await evm({ jsonrpc: "2.0", method: "eth_sendRawTransaction", params: { raw } })).toMatchObject({ status: 204, text: "" });
    expect(sent()).toEqual([raw]);

    // An empty batch is a single Invalid Request object, not an empty array.
    const empty = await evm([]);
    expect(Array.isArray(empty.json)).toBe(false);
    expect(empty.json).toMatchObject({ id: null, error: { code: -32600 } });

    // A mixed batch answers each request and the invalid entry, but not the
    // notification; a batch of notifications only returns nothing at all.
    const mixed = await evm([
      { jsonrpc: "2.0", id: 1, method: "eth_chainId", params: [] },
      { jsonrpc: "2.0", method: "eth_sendRawTransaction", params: ["0xbeef"] },
      { foo: "boo" },
      { jsonrpc: "2.0", id: 2, method: "eth_blockNumber", params: [] },
    ]);
    expect(mixed.json).toEqual([
      { jsonrpc: "2.0", id: 1, result: "0x2105" },
      { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid Request" } },
      { jsonrpc: "2.0", id: 2, result: "0x1000" },
    ]);
    expect(sent()).toEqual([raw, "0xbeef"]);
    expect(await evm([{ jsonrpc: "2.0", method: "eth_chainId", params: [] }])).toMatchObject({ status: 204, text: "" });

    // Unparseable JSON is a Parse error, distinct from Invalid Request.
    expect((await post("/evm/base", "{nope")).json).toMatchObject({ id: null, error: { code: -32700 } });

    // The Solana side shares the envelope: valid answers, versionless is
    // refused, and a notification is silent.
    const solana = (body: unknown) => post("/solana/mainnet-beta", JSON.stringify(body));
    expect((await solana({ jsonrpc: "2.0", id: 1, method: "getSlot", params: [] })).json)
      .toMatchObject({ id: 1, result: 100_000 });
    expect((await solana({ id: 1, method: "getSlot", params: [] })).json)
      .toMatchObject({ id: 1, error: { code: -32600 } });
    expect(await solana({ jsonrpc: "2.0", method: "getSlot", params: [] })).toMatchObject({ status: 204, text: "" });
  });
});
