// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { bulkClass, surfacesOf } from "../src/scanner/inspect/surfaces.ts";

describe('scanner MCP config surface (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("classifies a project MCP config as agent instructions, not bulk data", () => {
    expect(surfacesOf(".mcp.json")).toContain("agentInstructions");
    expect(surfacesOf("tools/.mcp.json")).toContain("agentInstructions");
    expect(bulkClass(".mcp.json", surfacesOf(".mcp.json"))).toBeNull();
    expect(surfacesOf("mcp.json")).not.toContain("agentInstructions");
    expect(bulkClass("data.json", surfacesOf("data.json"))).toBe("data");
  });
});
