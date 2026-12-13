// spec/contributor/rendering.md, "A template that carries project.json or lacks SKILL.md, or a manifest that fails the field checks, refuses"
import { describe, expect, it } from "vitest";
import { renderInstallGuide } from "../src/render/installGuide.ts";
import { createInstallCommand, productionAuthority } from "../src/render/installerProgram.ts";

describe("generated reviewer skill names for long project ids", () => {
  it.each([44, 48])("renders an install guide for a %i-character project id", (length) => {
    const projectId = "a".repeat(length);
    const skillName = `review-${projectId}-contributions`;
    expect(skillName.length).toBeGreaterThan(64);
    const guide = renderInstallGuide({
      artifactOrigin: `https://slop.cash/projects/${projectId}`,
      client: "codex",
      skillName,
      skillRepositoryPath: "skills/project-reviewer-template",
    });
    expect(guide.kind).toBe("guide");
  });

  it("builds an install command for the longest generated reviewer name", () => {
    const skillName = `review-${"a".repeat(48)}-contributions`;
    const command = createInstallCommand({
      artifactOrigin: `https://slop.cash/projects/${"a".repeat(48)}`,
      skillsRoot: "/tmp/skills",
      skillName,
      skillRepositoryPath: "skills/project-reviewer-template",
      authority: productionAuthority,
    });
    expect(command.kind).toBe("text");
  });

  it("still refuses an arbitrary skill name over 64 characters", () => {
    const guide = renderInstallGuide({
      artifactOrigin: "https://slop.cash/projects/example",
      client: "codex",
      skillName: "a".repeat(65),
      skillRepositoryPath: "skills/project-reviewer-template",
    });
    expect(guide).toEqual({ kind: "refused", message: "skill name is invalid" });
  });
});
