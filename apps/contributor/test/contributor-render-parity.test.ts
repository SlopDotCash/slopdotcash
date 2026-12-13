import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const { renderProjectSkill } = createRequire(import.meta.url)("../../../src/lib/project-skill.mjs");

const encoder = new TextEncoder();

function render(skillBytes: Uint8Array) {
  return renderProjectSkill({
    role: "contributor",
    templateFiles: { "SKILL.md": skillBytes },
    manifest: {
      id: "demo",
      skill: { id: "contribute-to-demo", sourcePath: "skills/project-contributor-template" },
      repositories: [{ id: "acme/demo", integrationBranch: "main" }],
      contribution: {
        approvedScope: "scope",
        contributionGuide: "guide",
        supportedTasks: "tasks",
        requiredTests: "tests",
        reviewExpectations: "review",
        securityContact: "security",
        closurePolicy: "closure",
        maintainerNotes: "notes",
      },
    },
    registry: { revision: 1, manifestSha256: "a".repeat(64) },
  });
}

describe("published skill render parity", () => {
  it("keeps a template byte order mark the installer rebuilds", () => {
    const rendered = render(new Uint8Array([0xef, 0xbb, 0xbf, ...encoder.encode("# {{SLOP_SKILL_NAME}}\n")]));
    expect([...rendered["SKILL.md"].subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(new TextDecoder("utf-8", { ignoreBOM: true }).decode(rendered["SKILL.md"])).toBe("\uFEFF# contribute-to-demo\n");
  });

  it("refuses an unknown placeholder the installer refuses", () => {
    expect(() => render(encoder.encode("# {{SLOP_FOO1}}\n"))).toThrow(/unknown placeholder/);
    expect(() => render(encoder.encode("# {{SLOP_FOO\n"))).toThrow(/unknown placeholder/);
    expect(() => render(encoder.encode("# {{SLOP_SKILL_NAME}} on `{{SLOP_INTEGRATION_BRANCH}}`\n"))).not.toThrow();
  });
});
