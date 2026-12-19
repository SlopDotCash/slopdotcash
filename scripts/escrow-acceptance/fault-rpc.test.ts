import { expect, test } from "bun:test";
import { FaultRpc } from "./shared";

test("a lookup method armed twice fails twice before passing through", async () => {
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
      lookups: ["eth_getTransactionReceipt", "eth_getTransactionReceipt"],
      onLoss: async () => {},
    });
    expect(await call("eth_sendRawTransaction")).toBe(503);
    expect(await call("eth_getTransactionReceipt")).toBe(503);
    expect(await call("eth_getTransactionReceipt")).toBe(503);
    expect(await call("eth_getTransactionReceipt")).toBe(200);
  } finally {
    proxy.stop();
    upstream.stop(true);
  }
});
