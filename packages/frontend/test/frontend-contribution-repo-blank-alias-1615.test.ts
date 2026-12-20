// spec/frontend/views.md, "Suggested work lists the wanted issues first, unclaimed before taken, at most ten, and a failed wanted read leaves the suggestions as before"
import { describe, expect, it } from "vitest";
import { contributionRepository, projectPrompt } from "../src/screens/projects/summary.ts";

describe("contributionRepository blank alias", () => {
  it("falls back to the repository id when the last alias is blank", () => {
    expect(contributionRepository({ repositories: [{ id: "owner/repo", aliases: ["old/repo", " "] }] })).toBe("owner/repo");
  });
  it("trims a padded alias", () => {
    expect(contributionRepository({ repositories: [{ id: "owner/repo", aliases: [" owner/repo "] }] })).toBe("owner/repo");
  });
  it("keeps the last usable alias ahead of the id", () => {
    expect(contributionRepository({ repositories: [{ id: "owner/repo", aliases: ["old/repo", "new/repo"] }] })).toBe("new/repo");
  });
  it("is undefined when neither alias nor id is usable, so the prompt bootstraps", () => {
    const project = { repositories: [{ id: " ", aliases: [""] }] };
    expect(contributionRepository(project)).toBeUndefined();
    expect(projectPrompt(project, "https://example.com")).not.toContain("github.com");
  });
});
