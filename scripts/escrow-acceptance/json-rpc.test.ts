import { expect, test } from "bun:test";
import { jsonRpc } from "./shared";

const stub = (body: unknown) => {
  globalThis.fetch = (async () =>
    new Response(JSON.stringify(body), { status: 200 })) as typeof fetch;
};

test("an RPC response with neither result nor error is refused, not read as undefined", async () => {
  stub({ jsonrpc: "2.0", id: 1 });
  await expect(jsonRpc("http://127.0.0.1:1", "eth_chainId", [])).rejects.toThrow(
    "neither result nor error",
  );
  stub(null);
  await expect(jsonRpc("http://127.0.0.1:1", "eth_chainId", [])).rejects.toThrow(
    "not an object",
  );
  stub({ jsonrpc: "2.0", id: 2, result: "0x1" });
  await expect(jsonRpc("http://127.0.0.1:1", "eth_chainId", [])).rejects.toThrow(
    "id does not match",
  );
  stub({ jsonrpc: "2.0", id: 1, result: null });
  await expect(jsonRpc("http://127.0.0.1:1", "eth_chainId", [])).resolves.toBeNull();
});
