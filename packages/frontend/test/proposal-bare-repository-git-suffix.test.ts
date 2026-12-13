import { describe, expect, it } from "vitest";
import { normalizeRepositoryInput } from "../src/flows/projects/proposal.ts";

describe("normalizeRepositoryInput", () => {
  it(`reads a bare owner/name.git as the same repository as the link and ssh forms (spec/backend/projects.md, "Creation and stored-application publication record a paused revision 1")`, () => {
    expect(normalizeRepositoryInput("slop/tool.git")).toBe("slop/tool");
    expect(normalizeRepositoryInput("slop/tool.git/")).toBe("slop/tool");
    expect(normalizeRepositoryInput("slop/tool.GIT")).toBe("slop/tool");
    expect(normalizeRepositoryInput("github.com/slop/tool.git")).toBe("slop/tool");
    expect(normalizeRepositoryInput("git@github.com:slop/tool.git")).toBe("slop/tool");
    expect(normalizeRepositoryInput("slop/tool")).toBe("slop/tool");
    expect(normalizeRepositoryInput("slop/tool/")).toBe("slop/tool");
    expect(normalizeRepositoryInput("slop/.git")).toBe("slop/.git");
    expect(normalizeRepositoryInput("-/-")).toBe("-/-");
  });
});
