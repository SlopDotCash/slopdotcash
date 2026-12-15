// spec/contributor/rendering.md, "A template that carries project.json or lacks SKILL.md, or a manifest that fails the field checks, refuses"
import { describe, expect, it } from "vitest";
import { isRepositoryId } from "../src/render/fields.ts";

describe("isRepositoryId owner spelling", () => {
  it("refuses owners no GitHub username can spell", () => {
    for (const value of ["-foo/repo", "foo-/repo", "foo--bar/repo", "foo_bar/repo", "foo.bar/repo", "-/repo"]) {
      expect(isRepositoryId(value)).toBe(false);
    }
  });
  it("still accepts ordinary owners and repository names", () => {
    expect(isRepositoryId("SlopDotCash/slopdotcash")).toBe(true);
    expect(isRepositoryId("foo-bar/my.repo_name-1")).toBe(true);
    expect(isRepositoryId("a/b")).toBe(true);
  });
});
