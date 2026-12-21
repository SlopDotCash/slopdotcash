// spec/frontend/presentation.md, "Agent shortcuts sit beside the generic agent setup and opening one also copies the prompt"
import { describe, expect, it } from "vitest";
import { bountyPrompt } from "../src/screens/funding/awards/BountyIntroduction.tsx";

const prompt = "Read https://slop.cash/SKILL.md and follow its private security reporting workflow for github.com/owner/repo.";

describe("bounty prompt", () => {
  it("names the repository recorded as its GitHub address", () => {
    expect(bountyPrompt("https://slop.cash", "https://github.com/owner/repo")).toBe(prompt);
    expect(bountyPrompt("https://slop.cash", "owner/repo.git/")).toBe(prompt);
  });
  it("still names a plain owner and repository recording", () => {
    expect(bountyPrompt("https://slop.cash", "owner/repo")).toBe(prompt);
  });
});
