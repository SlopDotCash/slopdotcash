import { describe, expect, it } from "vitest";
import { agentMarkOf } from "../src/components/AgentMark.tsx";
describe("agent mark", () => {
  it("an unknown agent wears no broken mark", () => {
    expect(agentMarkOf("Unknown Agent")).toBeUndefined();
    expect(agentMarkOf("")).toBeUndefined();
  });
  it("a known agent keeps its mark", () => {
    expect(agentMarkOf("Codex")).toContain("codex.svg");
  });
});
