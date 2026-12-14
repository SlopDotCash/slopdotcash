import { describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs renderer, no types
import { renderProjectSkill } from "../../../src/lib/project-skill.mjs";

const contribution = Object.fromEntries(
  ["approvedScope", "contributionGuide", "supportedTasks", "requiredTests", "reviewExpectations", "securityContact", "closurePolicy", "maintainerNotes"].map((field) => [field, "x"]),
);
const render = (skillId: string, repository: string) => renderProjectSkill({
  role: "contributor",
  templateFiles: { "SKILL.md": "name: {{SLOP_SKILL_NAME}} repo: {{SLOP_REPOSITORY}}" },
  manifest: {
    id: "demo",
    skill: { id: skillId, sourcePath: "skills/project-contributor-template" },
    repositories: [{ id: repository, integrationBranch: "develop" }],
    contribution,
  },
  registry: { revision: 1, manifestSha256: "0".repeat(64) },
});

describe("renderProjectSkill gate", () => {
  it("renders the canonical skill id and a plain repository", () => {
    expect(new TextDecoder().decode(render("contribute-to-demo", "owner/repo")["SKILL.md"])).toContain("contribute-to-demo");
  });
  it("refuses a non-canonical skill id and a dot-component repository", () => {
    expect(() => render("../../evil", "owner/repo")).toThrow(/cannot render/);
    expect(() => render("contribute-to-other", "owner/repo")).toThrow(/cannot render/);
    expect(() => render("contribute-to-demo", "../..")).toThrow(/cannot render/);
    expect(() => render("contribute-to-demo", "owner/..")).toThrow(/cannot render/);
  });
});
