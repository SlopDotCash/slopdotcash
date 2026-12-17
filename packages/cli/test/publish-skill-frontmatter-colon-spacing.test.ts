import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

function makeSkillRepo(skillContent: string): string {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-publish-colon-spacing-"));
  execFileSync("git", ["-c", "init.defaultBranch=main", "init", "-q"], { cwd: scratch });
  execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: scratch });
  execFileSync("git", ["config", "user.name", "Test"], { cwd: scratch });
  fs.mkdirSync(path.join(scratch, "skills", "slop-contributor"), { recursive: true });
  fs.writeFileSync(path.join(scratch, "skills", "slop-contributor", "SKILL.md"), skillContent);
  execFileSync("git", ["add", "-A"], { cwd: scratch });
  execFileSync("git", ["commit", "-q", "-m", "init"], { cwd: scratch });
  return scratch;
}

async function validate(skillContent: string): Promise<{ readonly code: number; readonly out: string }> {
  const scratch = makeSkillRepo(skillContent);
  try {
    const stdout: string[] = [];
    const io: CliIo = {
      writeOut: (text) => {
        stdout.push(text);
      },
      writeErr: () => undefined,
    };
    const code = await runCli({
      argv: ["publish-skill", "validate", "--skill", "slop-contributor", "--json"],
      commands,
      rootDir: scratch,
      cwd: scratch,
      io,
    });
    return { code, out: stdout.join("") };
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}

describe("publish-skill frontmatter colon spacing", () => {
  test("refuses a frontmatter entry whose colon is not followed by a space", async () => {
    for (const content of [
      "---\nname:slop-contributor\ndescription: Valid contributor skill\n---\n\n# Slop\n",
      "---\nname:\tslop-contributor\ndescription: Valid contributor skill\n---\n\n# Slop\n",
      "---\nname: slop-contributor\ndescription: Valid contributor skill\nmetadata:\n  author:slopdotcash\n---\n\n# Slop\n",
    ]) {
      const result = await validate(content);
      expect(result.code).toBe(1);
      const parsed = JSON.parse(result.out) as { readonly ok: boolean; readonly error: string };
      expect(parsed.ok).toBe(false);
      expect(parsed.error).toContain("Invalid");
    }
  });

  test("still validates entries whose colon is followed by a space or ends the line", async () => {
    const result = await validate(
      "---\nname: slop-contributor\ndescription: Valid contributor skill\nmetadata:\n  author: slopdotcash\n---\n\n# Slop\n",
    );
    expect(result.code).toBe(0);
    const parsed = JSON.parse(result.out) as {
      readonly ok: boolean;
      readonly data: { readonly skills: readonly { readonly name: string; readonly author: string | null }[] };
    };
    expect(parsed.ok).toBe(true);
    expect(parsed.data.skills[0]).toMatchObject({ name: "slop-contributor", author: "slopdotcash" });
  });
});
