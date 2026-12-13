// spec/contributor/rendering.md, "A template that carries project.json or lacks SKILL.md, or a manifest that fails the field checks, refuses"
import { describe, expect, it } from "vitest";
import { storedZip } from "../src/render/archive.ts";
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
});

describe('stored skill archive paths (spec/contributor/skillRendering.md, "Rendering depends only on the template commit and the approved revision")', () => {
  it("keeps one entry per path when the file list repeats a path", () => {
    const encoder = new TextEncoder();
    const archive = storedZip([
      { path: "SKILL.md", bytes: encoder.encode("first") },
      { path: "SKILL.md", bytes: encoder.encode("second") },
    ]);
    const text = new TextDecoder().decode(archive);
    expect(text.split("SKILL.md").length - 1).toBe(2);
    expect(text).toContain("second");
    expect(text).not.toContain("first");
  });
});
