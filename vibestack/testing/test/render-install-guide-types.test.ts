import { describe, expect, it } from "vitest";

describe("render-install-guide input types", () => {
  it("refuses non-string values that only pass the patterns by coercion", async () => {
    const mod = (await import("../../../scripts/render-install-guide.mjs" as string)) as any;
    const base = {
      artifactOrigin: "https://slop.cash/projects/slop",
      client: "codex",
      skillName: "slop-contributor",
      skillRepositoryPath: "skills/slop-contributor",
    };
    // RegExp.test coerces: null and 123 read as the skill names "null"/"123",
    // and a one-element array reads as its element.
    expect(() => mod.renderInstallGuide({ ...base, skillName: null, skillRepositoryPath: "skills/null" })).toThrow("skill name is invalid");
    expect(() => mod.renderInstallGuide({ ...base, skillName: 123, skillRepositoryPath: "skills/123" })).toThrow("skill name is invalid");
    expect(() => mod.renderInstallGuide({ ...base, artifactOrigin: ["https://slop.cash/projects/slop"] })).toThrow("artifact origin");
    expect(() => mod.renderInstallGuide({ ...base, skillRepositoryPath: ["skills/project-contributor-template"] })).toThrow("skill source path");
    expect(mod.renderInstallGuide(base)).toContain("# Install slop-contributor for Codex");
  });
});
