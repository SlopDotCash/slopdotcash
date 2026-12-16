import { describe, expect, it } from "vitest";
import { rpcFaults } from "../src/testing/chains/faults.ts";
const upstream = async () => new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: "0xZZ" }), { headers: { "content-type": "application/json" } });
describe("wrong chain fault", () => {
  it("a malformed chain id result is passed through, not thrown on", async () => {
    const handler = rpcFaults(upstream, [{ method: "eth_chainId", fault: "wrongChain" }]);
    const response = await handler(new Request("http://127.0.0.1/", { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_chainId", params: [] }) }));
    expect(await response.json()).toEqual({ jsonrpc: "2.0", id: 1, result: "0xZZ" });
  });
  it("a well-formed chain id still shifts", async () => {
    const good = async () => new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: "0x1" }), { headers: { "content-type": "application/json" } });
    const handler = rpcFaults(good, [{ method: "eth_chainId", fault: "wrongChain" }]);
    const response = await handler(new Request("http://127.0.0.1/", { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_chainId", params: [] }) }));
    expect(await response.json()).toEqual({ jsonrpc: "2.0", id: 1, result: "0x2" });
  });
});
