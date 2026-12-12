// spec/contributor/mcpServer.md, "Only POST JSON requests reach the MCP server and every response is uncached"
import { describe, expect, it } from "vitest";
import { negotiateProtocolVersion } from "../src/mcp/protocol.ts";

describe("MCP protocol version negotiation", () => {
  it("echoes a supported version the client asks for", () => {
    expect(negotiateProtocolVersion("2025-06-18")).toBe("2025-06-18");
    expect(negotiateProtocolVersion("2025-03-26")).toBe("2025-03-26");
    expect(negotiateProtocolVersion("2024-11-05")).toBe("2024-11-05");
  });

  it("answers an unsupported version with the latest supported version", () => {
    expect(negotiateProtocolVersion("2025-11-25")).toBe("2025-06-18");
    expect(negotiateProtocolVersion("2026-07-28")).toBe("2025-06-18");
    expect(negotiateProtocolVersion(undefined)).toBe("2025-06-18");
  });
});
