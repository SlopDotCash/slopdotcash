import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

function createRecorder(): { readonly io: CliIo; readonly out: () => string } {
  const stdout: string[] = [];
  const stderr: string[] = [];
  return {
    io: {
      writeOut: (text) => {
        stdout.push(text);
      },
      writeErr: (text) => {
        stderr.push(text);
      },
    },
    out: () => stdout.join(""),
  };
}

function makeSkillRepo(skillContent: string): string {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-publish-delimiter-"));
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

describe("publish-skill frontmatter delimiters", () => {
  test("accepts trailing spaces and comments on the YAML document markers", async () => {
    const cases = [
      '--- # contributor skill\nname: slop-contributor\ndescription: "Valid contributor skill"\n--- # end\n\n# Slop\n',
      '---  \t\nname: slop-contributor\ndescription: "Valid contributor skill"\n--- \t\n\n# Slop\n',
      '--- # contributor skill\r\nname: slop-contributor\r\ndescription: "Valid contributor skill"\r\n--- # end',
    ];
    for (const content of cases) {
      const { code, out } = await validate(content);
      expect(code).toBe(0);
      const parsed = JSON.parse(out) as {
        readonly ok: boolean;
        readonly data: { readonly skills: readonly { readonly name: string; readonly description: string }[] };
      };
      expect(parsed.ok).toBe(true);
      expect(parsed.data.skills[0]).toMatchObject({
        name: "slop-contributor",
        description: "Valid contributor skill",
      });
    }
  });

  test("still rejects markers fused to other text", async () => {
    const fused = await validate(
      '---# contributor skill\nname: slop-contributor\ndescription: "Valid contributor skill"\n---\n',
    );
    expect(fused.code).toBe(1);
    expect(fused.out).toContain("No YAML frontmatter found.");

    const extra = await validate(
      '---\nname: slop-contributor\ndescription: "Valid contributor skill"\n---extra\n',
    );
    expect(extra.code).toBe(1);
    expect(extra.out).toContain("Invalid frontmatter closing delimiter.");
  });
});
