import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

async function validate(descriptionLine: string): Promise<{ readonly code: number; readonly out: string }> {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-publish-colon-"));
  try {
    execFileSync("git", ["-c", "init.defaultBranch=main", "init", "-q"], { cwd: scratch });
    execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: scratch });
    execFileSync("git", ["config", "user.name", "Test"], { cwd: scratch });
    fs.mkdirSync(path.join(scratch, "skills", "slop-contributor"), { recursive: true });
    fs.writeFileSync(
      path.join(scratch, "skills", "slop-contributor", "SKILL.md"),
      `---\nname: slop-contributor\ndescription: ${descriptionLine}\n---\n\n# Slop\n`,
    );
    execFileSync("git", ["add", "-A"], { cwd: scratch });
    execFileSync("git", ["commit", "-q", "-m", "init"], { cwd: scratch });
    const stdout: string[] = [];
    const io: CliIo = { writeOut: (text) => { stdout.push(text); }, writeErr: () => undefined };
    const code = await runCli({ argv: ["publish-skill", "validate", "--skill", "slop-contributor", "--json"], commands, rootDir: scratch, cwd: scratch, io });
    return { code, out: stdout.join("") };
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}

describe("publish-skill frontmatter plain scalar", () => {
  test("refuses an unquoted description YAML cannot read back", async () => {
    const refused = await validate("Use: when a contributor asks for help");
    expect(refused.code).toBe(1);
    expect(refused.out).toContain('Invalid frontmatter value for "description".');
    expect((await validate('"Use: when a contributor asks for help"')).code).toBe(0);
    expect((await validate("Use when a contributor asks for help")).code).toBe(0);
  });
});
