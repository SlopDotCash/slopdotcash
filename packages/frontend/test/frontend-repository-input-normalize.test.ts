// spec/backend/projects.md, "Creation and stored-application publication record a paused revision 1"
import { describe, expect, it } from "vitest";
import { normalizeRepositoryInput, validRepositoryPath } from "../src/flows/projects/proposal.ts";

describe("repository input", () => {
  it("normalizes no repository input naming a dot segment", () => {
    expect(normalizeRepositoryInput("https://github.com/SlopDotCash/slopdotcash")).toBe("SlopDotCash/slopdotcash");
    expect(normalizeRepositoryInput("github.com/github.com/owner/repo")).toBe("owner/repo");
    expect(normalizeRepositoryInput("github.com/../repo")).toBe("github.com/../repo");
    expect(validRepositoryPath(normalizeRepositoryInput("github.com/../repo"))).toBe(false);
    expect(normalizeRepositoryInput("owner/repo/")).toBe("owner/repo");
  });
});
