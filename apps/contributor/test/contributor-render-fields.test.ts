// spec/contributor/rendering.md, "A template that carries project.json or lacks SKILL.md, or a manifest that fails the field checks, refuses"
import { describe, expect, it } from "vitest";
import { isIntegrationBranch, isRepositoryId } from "../src/render/fields.ts";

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

describe("isIntegrationBranch", () => {
  it("accepts ordinary branch names", () => {
    expect(isIntegrationBranch("main")).toBe(true);
    expect(isIntegrationBranch("feat/x-1")).toBe(true);
  });

  it("refuses branches carrying an unresolved SLOP placeholder", () => {
    expect(isIntegrationBranch("feat/{{SLOP_PROJECT_ID}}")).toBe(false);
    expect(isIntegrationBranch("feat/{x}")).toBe(false);
  });
});
