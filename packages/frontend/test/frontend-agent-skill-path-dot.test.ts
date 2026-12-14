// spec/frontend/presentation.md, "Home offers a Contributor / Maintainer switch whose journey sets the heading, the prompt and every agent's skill address together"
import { describe, expect, it } from "vitest";
import { bootstrapPrompt, projectSkillPath, siteOrigin } from "../src/screens/home/agentLinks.ts";

describe("agent skill address", () => {
  it("keeps an agent skill address inside its project", () => {
    expect(projectSkillPath("..")).toBe("/projects/%2E%2E/SKILL.md");
    expect(projectSkillPath(".")).toBe("/projects/%2E/SKILL.md");
    expect(projectSkillPath("slop")).toBe("/projects/slop/SKILL.md");
    expect(siteOrigin("https://slop.cash//")).toBe("https://slop.cash");
    expect(bootstrapPrompt("https://slop.cash//", "SKILL.md")).toBe("Read https://slop.cash/SKILL.md and follow it.");
    expect(bootstrapPrompt("https://slop.cash", "/SKILL.md")).toBe("Read https://slop.cash/SKILL.md and follow it.");
  });
});
