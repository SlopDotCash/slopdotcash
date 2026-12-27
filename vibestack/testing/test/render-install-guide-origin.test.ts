import { describe, expect, it } from "vitest";

describe("render-install-guide artifact origin", () => {
  it("refuses a project segment that is not a canonical project id", async () => {
    const mod = (await import("../../../scripts/render-install-guide.mjs" as string)) as any;
    const base = {
      client: "codex",
      skillName: "contribute-to-valid-project",
      skillRepositoryPath: "skills/project-contributor-template",
    };
    // A project id is at most 43 characters and starts and ends with a
    // lowercase letter or digit (PROJECT_ID in src/lib/project-schema.mjs);
    // the artifact origin names that id.
    for (const slug of ["-", "-abc", "abc-", "a".repeat(44)]) {
      expect(() =>
        mod.renderInstallGuide({
          ...base,
          artifactOrigin: `https://slop.cash/projects/${slug}`,
        }),
      ).toThrow("artifact origin must be a canonical slop.cash project URL");
    }
    for (const slug of ["a", "valid-project", "a".repeat(43)]) {
      expect(
        mod.renderInstallGuide({
          ...base,
          artifactOrigin: `https://slop.cash/projects/${slug}`,
        }),
      ).toContain("# Install contribute-to-valid-project for Codex");
    }
  });
});
