import { execFileSync } from "node:child_process";
import path from "node:path";
import { describe, expect, test } from "vitest";

const repoRoot = path.resolve(import.meta.dirname, "../../..");
const script = path.join(repoRoot, "scripts", "render-install-guide.mjs");

function render(skill: string): { readonly status: number; readonly stdout: string; readonly stderr: string } {
  try {
    const stdout = execFileSync(
      process.execPath,
      [script, "--artifact-origin", "https://slop.cash/projects/foo", "--client", "codex", "--skill", skill, "--source", `skills/${skill}`],
      { cwd: repoRoot, encoding: "utf8" },
    );
    return { status: 0, stdout, stderr: "" };
  } catch (error) {
    const failed = error as { readonly status?: number; readonly stdout?: string; readonly stderr?: string };
    return { status: failed.status ?? 1, stdout: failed.stdout ?? "", stderr: failed.stderr ?? "" };
  }
}

describe("render-install-guide skill name", () => {
  test('a skill name carries no consecutive or trailing hyphens (spec/contributor/installation.md, "Story: Install, update, and roll back a verified project skill")', () => {
    for (const invalid of ["a--b", "foo-", "-foo", "a".repeat(65)]) {
      const result = render(invalid);
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain("skill name is invalid");
    }
    for (const valid of ["a", "contribute-to-foo", "a".repeat(64)]) {
      expect(render(valid).status).toBe(0);
    }
  });
});
