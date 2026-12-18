// spec/frontend/presentation.md, "Agent shortcuts sit beside the generic agent setup and opening one also copies the prompt"
import { describe, expect, it } from "vitest";
import { projectSkillPath } from "../src/screens/home/agentLinks.ts";

describe("projectSkillPath dot segment", () => {
  it("keeps a dot-only slug inside the projects path", () => {
    expect(projectSkillPath("..")).toBe("/projects/%2E%2E/SKILL.md");
    expect(projectSkillPath(".")).toBe("/projects/%2E/SKILL.md");
    expect(projectSkillPath("eliza")).toBe("/projects/eliza/SKILL.md");
  });
});
