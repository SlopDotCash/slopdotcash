// spec/contributor/mcpServer.md, "Only POST JSON requests reach the MCP server and every response is uncached"
import { describe, expect, it } from "vitest";
import { negotiateProtocolVersion } from "../src/mcp/protocol.ts";

describe("negotiateProtocolVersion", () => {
  it("answers an unsupported requested version with the latest supported version", () => {
    expect(negotiateProtocolVersion("2025-11-25")).toBe("2025-06-18");
    expect(negotiateProtocolVersion("2099-01-01")).toBe("2025-06-18");
  });

  it("keeps a supported requested version and the no-version default", () => {
    expect(negotiateProtocolVersion("2025-06-18")).toBe("2025-06-18");
    expect(negotiateProtocolVersion("2024-11-05")).toBe("2024-11-05");
    expect(negotiateProtocolVersion(undefined)).toBe("2025-03-26");
  });
});
