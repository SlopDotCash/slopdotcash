// spec/frontend/presentation.md, "Agent shortcuts sit beside the generic agent setup and opening one also copies the prompt"
import { describe, expect, it } from "vitest";
import { agentLinks, bootstrapPrompt, projectSkillPath, siteOrigin } from "../src/screens/home/agentLinks.ts";

describe("agent link recording spelling", () => {
  it("names a padded agent link the same as an ordinary one", () => {
    expect(siteOrigin(" https://slop.cash/// ")).toBe("https://slop.cash");
    expect(bootstrapPrompt(" https://slop.cash/ ", " /SKILL.md ")).toBe("Read https://slop.cash/SKILL.md and follow it.");
    expect(projectSkillPath(" my-project ")).toBe("/projects/my-project/SKILL.md");
    expect(agentLinks(" hello ", " https://slop.cash/ ", " /SKILL.md ")).toEqual(agentLinks("hello", "https://slop.cash", "/SKILL.md"));
  });

  it("still names an ordinary agent link as before", () => {
    expect(siteOrigin("https://slop.cash")).toBe("https://slop.cash");
    expect(bootstrapPrompt("https://slop.cash", "/SKILL.md")).toBe("Read https://slop.cash/SKILL.md and follow it.");
    expect(projectSkillPath("my-project")).toBe("/projects/my-project/SKILL.md");
  });
});
