// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const validate = (frontmatter: string): { status: number; output: string } => {
  const directory = mkdtempSync(join(tmpdir(), "quick-validate-"));
  try {
    writeFileSync(join(directory, "SKILL.md"), `---\n${frontmatter}\n---\n\n# Skill\n`);
    try {
      const output = execFileSync("python3", [new URL("../tools/quick_validate.py", import.meta.url).pathname, directory], { encoding: "utf8" });
      return { status: 0, output };
    } catch (error) {
      const failure = error as { status?: number; stdout?: string; stderr?: string };
      return { status: failure.status ?? 1, output: `${failure.stdout ?? ""}${failure.stderr ?? ""}` };
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
};

describe("quick_validate frontmatter keys", () => {
  it("reports non-string frontmatter keys instead of crashing", () => {
    const refused = validate("name: demo\ndescription: Demo skill\n1: surprise\ntrue: also\nextra: key");
    expect(refused.status).toBe(1);
    expect(refused.output).toContain("Unexpected key(s) in SKILL.md frontmatter:");
    expect(refused.output).toContain("1");
    expect(refused.output).not.toContain("TypeError");
    const accepted = validate("name: demo\ndescription: Demo skill");
    expect(accepted.status).toBe(0);
    expect(accepted.output).toContain("Skill is valid!");
  });
});
