// spec/contributor/mcpServer.md, "Only POST JSON requests reach the MCP server and every response is uncached"; spec/contributor/mcpServer.md, "Public tools read only public data and check_earnings requires an authenticated contributor"; spec/contributor/mcpServer.md, "check_points answers only the caller's own reward weights, this month provisional and one closed month as its verified ledger shows it"; spec/contributor/agentKey.md, "An agent key that fails never falls back to the session cookie, and the refusal says where to get one"
import { describe, expect, it } from "vitest";
import { negotiateProtocolVersion, parseToolName } from "../src/mcp/protocol.ts";

describe("MCP tool name recording spelling", () => {
  it("reads a padded or differently-cased tool name the same as an ordinary one", () => {
    expect(parseToolName(" Check_Points ")).toBe("CheckPoints");
    expect(parseToolName("FIND_FUNDED_WORK")).toBe("FindFundedWork");
    expect(parseToolName("check_points")).toBe("CheckPoints");
    expect(negotiateProtocolVersion(" 2025-06-18 ")).toBe("2025-06-18");
  });

  it("still reads an unknown tool as unknown and an unsupported version as the default", () => {
    expect(parseToolName("delete_everything")).toBe("UnknownTool");
    expect(negotiateProtocolVersion("1999-01-01")).toBe("2025-03-26");
    expect(negotiateProtocolVersion(undefined)).toBe("2025-03-26");
  });
});
