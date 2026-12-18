// spec/frontend/presentation.md, "Agent shortcuts sit beside the generic agent setup and opening one also copies the prompt"
import { describe, expect, it } from "vitest";
import { agentLinks, projectSkillPath } from "../src/screens/home/agentLinks.ts";

describe("agent link encoding", () => {
  it("keeps a valid surrogate pair and repairs only a lone surrogate", () => {
    const prompt = "Ship \u{1f680} now";
    const claude = agentLinks(prompt, "https://slop.cash").find((link) => link.agent === "Claude Code")?.href;
    expect(claude).toBe(`claude://code/new?q=${encodeURIComponent(prompt)}`);
    expect(projectSkillPath("rocket-\u{1f680}")).toBe(`/projects/rocket-${encodeURIComponent("\u{1f680}")}/SKILL.md`);
    const broken = agentLinks("broken \ud800 end", "https://slop.cash").find((link) => link.agent === "Claude Code")?.href;
    expect(broken).toBe(`claude://code/new?q=${encodeURIComponent("broken \ufffd end")}`);
  });
});
