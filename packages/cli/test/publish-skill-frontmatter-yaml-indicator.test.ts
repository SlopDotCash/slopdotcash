import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

function createRecorder(): { readonly io: CliIo; readonly out: () => string } {
  const stdout: string[] = [];
  return {
    io: { writeOut: (text) => { stdout.push(text); }, writeErr: () => undefined },
    out: () => stdout.join(""),
  };
}

async function validateDescription(description: string): Promise<{ readonly code: number; readonly out: string }> {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-publish-indicator-"));
  try {
    execFileSync("git", ["-c", "init.defaultBranch=main", "init", "-q"], { cwd: scratch });
    execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: scratch });
    execFileSync("git", ["config", "user.name", "Test"], { cwd: scratch });
    fs.mkdirSync(path.join(scratch, "skills", "slop-contributor"), { recursive: true });
    fs.writeFileSync(
      path.join(scratch, "skills", "slop-contributor", "SKILL.md"),
      `---\nname: slop-contributor\ndescription: ${description}\n---\n\n# Slop\n`,
    );
    execFileSync("git", ["add", "-A"], { cwd: scratch });
    execFileSync("git", ["commit", "-q", "-m", "init"], { cwd: scratch });
    const rec = createRecorder();
    const code = await runCli({
      argv: ["publish-skill", "validate", "--skill", "slop-contributor", "--json"],
      commands,
      rootDir: scratch,
      cwd: scratch,
      io: rec.io,
    });
    return { code, out: rec.out() };
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}

describe("publish-skill frontmatter YAML indicator", () => {
  test("refuses a plain scalar that YAML reads as a collection, alias, or anchored value", async () => {
    for (const description of ["[Use, this skill]", "*alias", "&anchor Use this skill", "- Use this skill"]) {
      const refused = await validateDescription(description);
      expect(refused.code).toBe(1);
      expect(refused.out).toContain('Invalid frontmatter value for "description".');
    }
  });

  test("the quoted spelling and honest plain scalars stay valid", async () => {
    expect((await validateDescription('"[Use, this skill]"')).code).toBe(0);
    expect((await validateDescription("-5 things to know")).code).toBe(0);
  });
});
