// spec/contributor/rendering.md, "A template that carries project.json or lacks SKILL.md, or a manifest that fails the field checks, refuses"
import { describe, expect, it } from "vitest";
import { isProjectSlug } from "../src/mcp/protocol.ts";
import { isProjectId, isRepositoryId } from "../src/render/fields.ts";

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
});

describe("project id length agreement between rendering and MCP", () => {
  it("accepts 43-, 44-, and 48-character project ids in both checks and refuses 49", () => {
    for (const length of [43, 44, 48]) {
      const id = `a${"b".repeat(length - 2)}c`;
      expect(isProjectId(id)).toBe(true);
      expect(isProjectSlug(id)).toBe(true);
    }
    const tooLong = `a${"b".repeat(47)}c`;
    expect(tooLong).toHaveLength(49);
    expect(isProjectId(tooLong)).toBe(false);
    expect(isProjectSlug(tooLong)).toBe(false);
  });
});
