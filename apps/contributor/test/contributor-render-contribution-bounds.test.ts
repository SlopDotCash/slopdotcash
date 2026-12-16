// spec/contributor/rendering.md, "A template that carries project.json or lacks SKILL.md, or a manifest that fails the field checks, refuses"
import { describe, expect, it } from "vitest";
import { contributionFields, templatePaths } from "../src/render/fields.ts";
import { renderProjectSkill } from "../src/render/render.ts";

const encoder = new TextEncoder();

function renderWith(contribution: Record<string, string>) {
  return renderProjectSkill({
    role: "contributor",
    templateFiles: [{ path: "SKILL.md", bytes: encoder.encode("name: {{SLOP_SKILL_NAME}}\n") }],
    manifest: {
      id: "foo",
      skill: { id: "contribute-to-foo", sourcePath: templatePaths.contributor },
      repositories: [{ id: "owner/foo", integrationBranch: "main" }],
      contribution,
    },
    registry: { revision: 1, manifestSha256: "0".repeat(64) },
  });
}

const valid = Object.fromEntries(contributionFields.map((field) => [field, `${field} text`]));

describe("renderProjectSkill contribution bounds", () => {
  it("renders contribution fields inside the project-schema bounds", () => {
    expect(renderWith({ ...valid, approvedScope: "abcdef" }).kind).toBe("rendered");
    expect(renderWith({ ...valid, maintainerNotes: "x".repeat(2000) }).kind).toBe("rendered");
  });

  it("refuses an approved scope shorter than the project schema allows", () => {
    expect(renderWith({ ...valid, approvedScope: "" })).toEqual({ kind: "refusedManifest" });
    expect(renderWith({ ...valid, approvedScope: "abcde" })).toEqual({ kind: "refusedManifest" });
  });

  it("refuses a contribution field longer than the project schema allows", () => {
    expect(renderWith({ ...valid, maintainerNotes: "x".repeat(2001) })).toEqual({ kind: "refusedManifest" });
  });
});
