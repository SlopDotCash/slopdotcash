// spec/contributor/mcpServer.md, "Public tools read only public data and check_earnings requires an authenticated contributor"
import { describe, expect, it } from "vitest";
import { parseToolName } from "../src/mcp/protocol.ts";
describe("MCP tool name recorded padded", () => {
  it("still calls that tool", () => {
    expect(parseToolName(" find_funded_work ")).toBe("FindFundedWork");
    expect(parseToolName("\tcheck_points\n")).toBe("CheckPoints");
  });
  it("still reads an ordinary, unknown, blank or differently-cased name as before", () => {
    expect(parseToolName("get_project_skill")).toBe("GetProjectSkill");
    expect(parseToolName("check_earnings")).toBe("CheckEarnings");
    expect(parseToolName("Find_Funded_Work")).toBe("UnknownTool");
    expect(parseToolName("unknown_tool")).toBe("UnknownTool");
    expect(parseToolName("   ")).toBe("UnknownTool");
    expect(parseToolName("")).toBe("UnknownTool");
  });
});
