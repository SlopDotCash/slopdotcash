// spec/contributor/skillRendering.md, "Rendering depends only on the template commit and the approved revision"
import { describe, expect, it } from "vitest";
import { renderProjectSkill } from "../../../src/lib/project-skill.mjs";

const contribution = {
  approvedScope: "scope",
  contributionGuide: "guide",
  supportedTasks: "tasks",
  requiredTests: "tests",
  reviewExpectations: "reviews",
  securityContact: "security",
  closurePolicy: "closure",
  maintainerNotes: "notes",
};

describe("project-skill renderer byte fidelity", () => {
  it("keeps a template SKILL.md byte-order mark like the Python authority renderer", () => {
    const skill = new Uint8Array([
      0xef,
      0xbb,
      0xbf,
      ...new TextEncoder().encode("---\nname: {{SLOP_SKILL_NAME}}\n---\n"),
    ]);
    const rendered = renderProjectSkill({
      role: "contributor",
      templateFiles: { "SKILL.md": skill },
      manifest: {
        id: "widget",
        skill: { id: "contribute-to-widget", sourcePath: "skills/project-contributor-template" },
        repositories: [{ id: "acme/widget", integrationBranch: "main" }],
        contribution,
      },
      registry: { revision: 1, manifestSha256: "0".repeat(64) },
    });
    expect([...(rendered["SKILL.md"]?.subarray(0, 3) ?? [])]).toEqual([0xef, 0xbb, 0xbf]);
    expect(new TextDecoder("utf-8", { ignoreBOM: true }).decode(rendered["SKILL.md"])).toContain(
      "name: contribute-to-widget",
    );
  });
});
