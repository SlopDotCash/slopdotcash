// spec/contributor/skillRendering.md, "Rendering depends only on the template commit and the approved revision"
import { describe, expect, it } from "vitest";
import { renderProjectSkill } from "../src/render/render.ts";

const encoder = new TextEncoder();
const manifest = {
  id: "widget",
  repositories: [{ id: "o/r", integrationBranch: "main" }],
  skill: { id: "contribute-to-widget", sourcePath: "skills/project-contributor-template" },
  contribution: {
    approvedScope: "bounded fixes",
    contributionGuide: "follow repository guidelines",
    supportedTasks: "bugs and tests",
    requiredTests: "run the required tests",
    reviewExpectations: "clear diffs",
    securityContact: "security@example.com",
    closurePolicy: "slopbot default",
    maintainerNotes: "[]",
  },
};
const registry = { revision: 1, manifestSha256: "a".repeat(64) };
const skill = { path: "SKILL.md", bytes: encoder.encode("# {{SLOP_SKILL_NAME}}\n") };

describe("template rendering", () => {
  it("refuses a template naming one file path twice", () => {
    const duplicated = renderProjectSkill({
      role: "contributor",
      templateFiles: [skill, { path: "guide.md", bytes: encoder.encode("first") }, { path: "guide.md", bytes: encoder.encode("second") }],
      manifest,
      registry,
    });
    expect(duplicated).toEqual({ kind: "refusedTemplate", problem: "duplicatePath" });
    const rendered = renderProjectSkill({ role: "contributor", templateFiles: [skill, { path: "guide.md", bytes: encoder.encode("only") }], manifest, registry });
    expect(rendered.kind).toBe("rendered");
  });
});
