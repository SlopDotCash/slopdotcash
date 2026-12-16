import { describe, expect, it } from "vitest";
import { createInstallCommand, productionAuthority } from "../src/render/installerProgram.ts";
describe("skills root shell quote", () => {
  it("a skills root cannot break out of its assignment", () => {
    const result = createInstallCommand({ artifactOrigin: "https://example.test", skillsRoot: '/tmp/$(touch pwned)"x', skillName: "contribute-to-slop", skillRepositoryPath: "skills/contribute-to-slop", authority: productionAuthority });
    expect(result.kind).toBe("text");
    if (result.kind === "text") {
      expect(result.text).toContain("SKILLS_ROOT='/tmp/$(touch pwned)\"x'");
      expect(result.text).not.toContain('SKILLS_ROOT="/tmp/$(touch pwned)"');
    }
  });
});
