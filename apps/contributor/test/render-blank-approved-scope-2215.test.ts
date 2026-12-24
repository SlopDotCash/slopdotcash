// spec/contributor/rendering.md, "A template that carries project.json or lacks SKILL.md, or a manifest that fails the field checks, refuses"
import { describe, expect, it } from "vitest";
import { renderProjectSkill } from "../src/render/render.ts";

const encoder = new TextEncoder();

function render(approvedScope: string) {
  return renderProjectSkill({
    role: "contributor",
    templateFiles: [{ path: "SKILL.md", bytes: encoder.encode("# Demo\n") }],
    manifest: {
      id: "demo",
      skill: { id: "contribute-to-demo", sourcePath: "skills/project-contributor-template" },
      repositories: [{ id: "acme/demo", integrationBranch: "main" }],
      contribution: {
        approvedScope,
        contributionGuide: "",
        supportedTasks: "",
        requiredTests: "",
        reviewExpectations: "",
        securityContact: "",
        closurePolicy: "",
        maintainerNotes: "",
      },
    },
    registry: { revision: 1, manifestSha256: "a".repeat(64) },
  });
}

describe("a manifest with a blank approved scope", () => {
  it("refuses instead of rendering a skill with no approved scope", () => {
    expect(render("")).toEqual({ kind: "refusedManifest" });
    expect(render("   ")).toEqual({ kind: "refusedManifest" });
  });

  it("still renders when the scope is written and optional fields are empty", () => {
    expect(render("Fix parser bugs").kind).toBe("rendered");
  });
});
