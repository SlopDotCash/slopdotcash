import { expect, test } from "bun:test";
import { FaultRpc } from "./shared";

test("a second lost response does not drop lookups still pending from the first", async () => {
  const upstream = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch: () => Response.json({ jsonrpc: "2.0", id: 1, result: "ok" }),
  });
  const proxy = new FaultRpc(`http://127.0.0.1:${upstream.port}`);
  const call = async (method: string) =>
    (
      await fetch(proxy.url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: [] }),
      })
    ).status;
  try {
    proxy.arm({
      send: "eth_sendRawTransaction",
      match: () => true,
      lookups: ["eth_getTransactionReceipt"],
      onLoss: async () => {},
    });
    expect(await call("eth_sendRawTransaction")).toBe(503);
    // Arm and lose a second send before the first receipt lookup happens.
    proxy.arm({
      send: "eth_sendRawTransaction",
      match: () => true,
      lookups: ["eth_getTransactionByHash"],
      onLoss: async () => {},
    });
    expect(await call("eth_sendRawTransaction")).toBe(503);
    // Both pending lookups fail once, then pass through.
    expect(await call("eth_getTransactionReceipt")).toBe(503);
    expect(await call("eth_getTransactionByHash")).toBe(503);
    expect(await call("eth_getTransactionReceipt")).toBe(200);
    expect(await call("eth_getTransactionByHash")).toBe(200);
  } finally {
    proxy.stop();
    upstream.stop(true);
  }
});
