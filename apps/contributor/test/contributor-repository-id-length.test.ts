// spec/contributor/rendering.md, "A template that carries project.json or lacks SKILL.md, or a manifest that fails the field checks, refuses"
import { describe, expect, it } from "vitest";
import { isRepositoryId } from "../src/render/fields.ts";

describe("contributor repository id", () => {
  it("a repository name past the GitHub length is not a repository id", () => {
    expect(isRepositoryId(`${"a".repeat(40)}/repo`)).toBe(false);
    expect(isRepositoryId(`owner/${"r".repeat(101)}`)).toBe(false);
    expect(isRepositoryId(`${"a".repeat(39)}/${"r".repeat(100)}`)).toBe(true);
    expect(isRepositoryId("SlopDotCash/slopdotcash")).toBe(true);
  });
});
