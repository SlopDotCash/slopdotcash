// spec/contributor/rendering.md, "A template that carries project.json or lacks SKILL.md, or a manifest that fails the field checks, refuses"
import { describe, expect, it } from "vitest";
import { renderProjectSkill } from "../src/render/render.ts";

const manifest = {
  id: "demo",
  skill: { id: "contribute-to-demo", sourcePath: "skills/project-contributor-template" },
  repositories: [{ id: "owner/demo", integrationBranch: "main" }],
  contribution: {
    approvedScope: "x", contributionGuide: "x", supportedTasks: "x", requiredTests: "x",
    reviewExpectations: "x", securityContact: "x", closurePolicy: "x", maintainerNotes: "x",
  },
};
const registry = { revision: 1, manifestSha256: "0".repeat(64) };
const skill = { path: "SKILL.md", bytes: new TextEncoder().encode("# Demo\n") };

describe("template path inside", () => {
  it("refuses a template path outside the skill", () => {
    for (const path of ["../evil.txt", "/abs.txt", "a//b.txt", "a\\b.txt", "./x.txt"]) {
      const rendered = renderProjectSkill({ role: "contributor", templateFiles: [skill, { path, bytes: new Uint8Array([1]) }], manifest, registry });
      expect(rendered).toEqual({ kind: "refusedTemplate", problem: "unsafePath" });
    }
  });
  it("still renders an inside path", () => {
    const rendered = renderProjectSkill({ role: "contributor", templateFiles: [skill, { path: "docs/guide.md", bytes: new Uint8Array([1]) }], manifest, registry });
    expect(rendered.kind).toBe("rendered");
  });
});
