// spec/contributor/mcpServer.md, "Only POST JSON requests reach the MCP server and every response is uncached"
import { describe, expect, it } from "vitest";
import { negotiateProtocolVersion } from "../src/mcp/protocol.ts";
describe("MCP protocol version recorded padded", () => {
  it("still negotiates that version", () => {
    expect(negotiateProtocolVersion(" 2025-06-18 ")).toBe("2025-06-18");
    expect(negotiateProtocolVersion("\t2024-11-05\n")).toBe("2024-11-05");
  });
  it("still negotiates an ordinary, unknown, blank or missing version as before", () => {
    expect(negotiateProtocolVersion("2025-06-18")).toBe("2025-06-18");
    expect(negotiateProtocolVersion("2025-03-26")).toBe("2025-03-26");
    expect(negotiateProtocolVersion(" 2099-01-01 ")).toBe("2025-03-26");
    expect(negotiateProtocolVersion("   ")).toBe("2025-03-26");
    expect(negotiateProtocolVersion(undefined)).toBe("2025-03-26");
  });
});
