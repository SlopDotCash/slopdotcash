// spec/frontend/presentation.md, "Agent shortcuts sit beside the generic agent setup and opening one also copies the prompt"
import { describe, expect, it } from "vitest";
import { bootstrapPrompt, projectSkillPath, siteOrigin } from "../src/screens/home/agentLinks.ts";

describe("agent skill address recorded padded or with trailing slashes", () => {
  it("reads a padded origin and skill path as one address", () => {
    expect(siteOrigin(" https://slop.cash/// ")).toBe("https://slop.cash");
    expect(bootstrapPrompt(" https://slop.cash// ", " SKILL.md ")).toBe("Read https://slop.cash/SKILL.md and follow it.");
    expect(bootstrapPrompt("https://slop.cash", "  ")).toContain("https://slop.cash/");
  });

  it("trims the project slug and reads the site skill for a blank one", () => {
    expect(projectSkillPath(" my project ")).toBe("/projects/my%20project/SKILL.md");
    expect(projectSkillPath("  ")).toBe("/SKILL.md");
  });
});
