// spec/contributor/mcpServer.md, "Only POST JSON requests reach the MCP server and every response is uncached"
import { Option, Schema } from "effect";
import { describe, expect, it } from "vitest";
import { JsonRpcRequest } from "../src/mcp/protocol.ts";

function accepted(value: unknown): boolean {
  return Option.isSome(Schema.decodeUnknownOption(JsonRpcRequest)(value, { onExcessProperty: "error" }));
}

describe("MCP JSON-RPC request id", () => {
  it("accepts string and integer ids, and an absent id for a notification", () => {
    expect(accepted({ jsonrpc: "2.0", id: 1, method: "ping" })).toBe(true);
    expect(accepted({ jsonrpc: "2.0", id: 0, method: "ping" })).toBe(true);
    expect(accepted({ jsonrpc: "2.0", id: "abc", method: "ping" })).toBe(true);
    expect(accepted({ jsonrpc: "2.0", method: "notifications/initialized" })).toBe(true);
  });

  it("refuses a null or fractional id", () => {
    expect(accepted({ jsonrpc: "2.0", id: null, method: "ping" })).toBe(false);
    expect(accepted({ jsonrpc: "2.0", id: 1.5, method: "ping" })).toBe(false);
    expect(accepted({ jsonrpc: "2.0", id: true, method: "ping" })).toBe(false);
  });
});
