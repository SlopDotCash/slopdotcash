import { execFileSync } from "node:child_process";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { renderInstallGuide } from "../../../apps/contributor/src/render/installGuide.ts";

const repoRoot = path.resolve(import.meta.dirname, "../../..");
const script = path.join(repoRoot, "scripts", "render-install-guide.mjs");

function render(artifactOrigin: string): { readonly status: number; readonly stdout: string; readonly stderr: string } {
  try {
    const stdout = execFileSync(
      process.execPath,
      [script, "--artifact-origin", artifactOrigin, "--client", "codex", "--skill", "slop", "--source", "skills/slop"],
      { cwd: repoRoot, encoding: "utf8" },
    );
    return { status: 0, stdout, stderr: "" };
  } catch (error) {
    const failed = error as { readonly status?: number; readonly stdout?: string; readonly stderr?: string };
    return { status: failed.status ?? 1, stdout: failed.stdout ?? "", stderr: failed.stderr ?? "" };
  }
}

describe("render-install-guide artifact origin", () => {
  test('the origin names a canonical project id (spec/contributor/installation.md, "Story: Install, update, and roll back a verified project skill")', () => {
    for (const invalid of [
      "https://slop.cash/projects/-",
      "https://slop.cash/projects/-foo",
      "https://slop.cash/projects/foo-",
      `https://slop.cash/projects/${"a".repeat(44)}`,
    ]) {
      const result = render(invalid);
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain("artifact origin must be a canonical slop.cash project URL");
      expect(
        renderInstallGuide({ artifactOrigin: invalid, client: "codex", skillName: "slop", skillRepositoryPath: "skills/slop" }),
      ).toEqual({ kind: "refused", message: "artifact origin must be a canonical slop.cash project URL" });
    }
    for (const origin of ["https://slop.cash/projects/slopdotcash", `https://slop.cash/projects/${"a".repeat(43)}`]) {
      const valid = render(origin);
      expect(valid.status).toBe(0);
      expect(valid.stdout).toContain("# Install slop for Codex");
      expect(
        renderInstallGuide({ artifactOrigin: origin, client: "codex", skillName: "slop", skillRepositoryPath: "skills/slop" }).kind,
      ).toBe("guide");
    }
  });
});
