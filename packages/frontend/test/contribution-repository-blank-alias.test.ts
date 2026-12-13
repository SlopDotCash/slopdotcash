import { describe, expect, it } from "vitest";
import { contributionRepository, projectPrompt } from "../src/screens/projects/summary.ts";

describe("contributionRepository", () => {
  it(`names the last named alias, else the repository itself (spec/frontend/presentation.md, "Agent shortcuts sit beside the generic agent setup and opening one also copies the prompt")`, () => {
    expect(contributionRepository({ repositories: [{ id: "owner/repo", aliases: ["old/repo", ""] }] })).toBe("old/repo");
    expect(contributionRepository({ repositories: [{ id: "owner/repo", aliases: ["  "] }] })).toBe("owner/repo");
    expect(contributionRepository({ repositories: [{ id: "owner/repo", aliases: [" old/repo "] }] })).toBe("old/repo");
    expect(contributionRepository({ repositories: [{ id: " owner/repo " }] })).toBe("owner/repo");
    expect(contributionRepository({ repositories: [{ id: "  ", aliases: [] }] })).toBeUndefined();
    expect(contributionRepository({ repositories: [] })).toBeUndefined();
    expect(projectPrompt({ repositories: [{ id: "owner/repo", aliases: [""] }] }, "https://slop.cash")).toBe(
      "Read https://slop.cash/SKILL.md and follow it to contribute to github.com/owner/repo.",
    );
  });
});
