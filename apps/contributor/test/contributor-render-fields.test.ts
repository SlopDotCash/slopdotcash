// spec/contributor/rendering.md, "A template that carries project.json or lacks SKILL.md, or a manifest that fails the field checks, refuses"
import { describe, expect, it } from "vitest";
import { isRepositoryId } from "../src/render/fields.ts";
import { renderProjectSkill } from "../src/render/render.ts";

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

describe('renderProjectSkill template paths (spec/contributor/rendering.md, "A template that carries project.json or lacks SKILL.md, or a manifest that fails the field checks, refuses")', () => {
  it("refuses a template naming one path twice and renders a template naming each path once", () => {
    const encoder = new TextEncoder();
    const input = {
      role: "contributor" as const,
      manifest: {
        id: "alpha",
        skill: { id: "contribute-to-alpha", sourcePath: "skills/project-contributor-template" },
        repositories: [{ id: "owner/alpha", integrationBranch: "main" }],
        contribution: {
          approvedScope: "scope",
          contributionGuide: "guide",
          supportedTasks: "tasks",
          requiredTests: "tests",
          reviewExpectations: "reviews",
          securityContact: "security",
          closurePolicy: "closure",
          maintainerNotes: "notes",
        },
      },
      registry: { revision: 1, manifestSha256: "0".repeat(64) },
    };
    const skill = { path: "SKILL.md", bytes: encoder.encode("# {{SLOP_SKILL_NAME}}\n") };
    const duplicated = renderProjectSkill({
      ...input,
      templateFiles: [
        skill,
        { path: "references/a.md", bytes: encoder.encode("first\n") },
        { path: "references/a.md", bytes: encoder.encode("second\n") },
      ],
    });
    expect(duplicated).toEqual({ kind: "refusedTemplate", problem: "duplicatePath" });
    const rendered = renderProjectSkill({
      ...input,
      templateFiles: [skill, { path: "references/a.md", bytes: encoder.encode("first\n") }],
    });
    expect(rendered.kind).toBe("rendered");
    if (rendered.kind === "rendered")
      expect(rendered.files.map((file) => file.path)).toEqual(["SKILL.md", "project.json", "references/a.md"]);
  });
});
