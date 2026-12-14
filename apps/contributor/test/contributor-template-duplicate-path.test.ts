// spec/contributor/skillRendering.md, "Rendering depends only on the template commit and the approved revision"
import { describe, expect, it } from "vitest";
import { templatePaths } from "../src/render/fields.ts";
import { renderProjectSkill } from "../src/render/render.ts";

const encoder = new TextEncoder();
const manifest = {
  id: "widget",
  repositories: [{ id: "o/r", integrationBranch: "main" }],
  skill: { id: "contribute-to-widget", sourcePath: templatePaths.contributor },
  contribution: {
    approvedScope: "bounded fixes",
    contributionGuide: "follow repository guidelines",
    supportedTasks: "bugs and tests",
    requiredTests: "run the required tests",
    reviewExpectations: "clear diffs",
    securityContact: "security@example.com",
    closurePolicy: "slopbot default",
    maintainerNotes: "none",
  },
};
const registry = { revision: 1, manifestSha256: "a".repeat(64) };
const skill = { path: "SKILL.md", bytes: encoder.encode("# {{SLOP_SKILL_NAME}}\n") };

describe("contributor template rendering", () => {
  it("a template naming one path twice is refused", () => {
    const rendered = renderProjectSkill({
      role: "contributor",
      templateFiles: [skill, { path: "notes.md", bytes: encoder.encode("first") }, { path: "notes.md", bytes: encoder.encode("second") }],
      manifest,
      registry,
    });
    expect(rendered.kind).toBe("refusedTemplate");
    const clean = renderProjectSkill({ role: "contributor", templateFiles: [skill], manifest, registry });
    expect(clean.kind).toBe("rendered");
  });
});
