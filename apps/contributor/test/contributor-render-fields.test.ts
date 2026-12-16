// spec/contributor/rendering.md, "A template that carries project.json or lacks SKILL.md, or a manifest that fails the field checks, refuses"
import { describe, expect, it } from "vitest";
import { isRepositoryId } from "../src/render/fields.ts";

describe("isRepositoryId", () => {
  it("accepts valid owner/repo identifiers", () => {
    expect(isRepositoryId("SlopDotCash/slopdotcash")).toBe(true);
    expect(isRepositoryId("acme/widget.js")).toBe(true);
    expect(isRepositoryId("my_org/my-repo.v2")).toBe(true);
  });

  it("rejects dot path-traversal segments", () => {
    expect(isRepositoryId("../..")).toBe(false);
    expect(isRepositoryId("./.")).toBe(false);
    expect(isRepositoryId("owner/..")).toBe(false);
    expect(isRepositoryId("owner/.")).toBe(false);
    expect(isRepositoryId("../repo")).toBe(false);
    expect(isRepositoryId("./repo")).toBe(false);
  });

  it("rejects unnamed or .git-suffixed segments", () => {
    expect(isRepositoryId(".../...")).toBe(false);
    expect(isRepositoryId("-/-")).toBe(false);
    expect(isRepositoryId("owner/...")).toBe(false);
    expect(isRepositoryId("owner/repo.git")).toBe(false);
    expect(isRepositoryId("owner/.git")).toBe(false);
  });
});
