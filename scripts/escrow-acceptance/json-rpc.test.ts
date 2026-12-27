import { afterEach, expect, test } from "bun:test";
import { jsonRpc, RpcError } from "./shared";

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

function respond(body: unknown) {
  globalThis.fetch = (async () =>
    new Response(JSON.stringify(body), {
      headers: { "content-type": "application/json" },
    })) as typeof fetch;
}

test("a response with neither result nor error is malformed, not undefined", async () => {
  for (const body of [{}, null, [], "ok", { error: null }]) {
    respond(body);
    await expect(jsonRpc("http://127.0.0.1:1", "eth_blockNumber", [])).rejects.toThrow(
      "eth_blockNumber: malformed RPC response",
    );
  }
});

test("a null result is a result, and an error still throws RpcError", async () => {
  respond({ jsonrpc: "2.0", id: 1, result: null });
  await expect(
    jsonRpc("http://127.0.0.1:1", "eth_getTransactionReceipt", []),
  ).resolves.toBeNull();
  respond({ jsonrpc: "2.0", id: 1, result: "0x1" });
  await expect(jsonRpc("http://127.0.0.1:1", "eth_blockNumber", [])).resolves.toBe(
    "0x1",
  );
  respond({
    jsonrpc: "2.0",
    id: 1,
    error: { message: "execution reverted", data: "0x" },
  });
  await expect(jsonRpc("http://127.0.0.1:1", "eth_call", [])).rejects.toBeInstanceOf(
    RpcError,
  );
});
