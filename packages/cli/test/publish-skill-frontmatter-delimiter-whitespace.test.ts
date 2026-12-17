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
  execFileSync("git", ["config", "core.autocrlf", "false"], { cwd: scratch });
  fs.mkdirSync(path.join(scratch, "skills", "slop-contributor"), { recursive: true });
  fs.writeFileSync(path.join(scratch, "skills", "slop-contributor", "SKILL.md"), skillContent);
  execFileSync("git", ["add", "-A"], { cwd: scratch });
  execFileSync("git", ["commit", "-q", "-m", "init"], { cwd: scratch });
  return scratch;
}

describe("publish-skill frontmatter delimiter whitespace", () => {
  test("validates frontmatter whose delimiters carry trailing whitespace", async () => {
    const cases = [
      '--- \nname: slop-contributor\ndescription: "Valid contributor skill"\n---\n\n# Slop\n',
      '---\nname: slop-contributor\ndescription: "Valid contributor skill"\n--- \t\n\n# Slop\n',
      '---\t\r\nname: slop-contributor\r\ndescription: "Valid contributor skill"\r\n---  ',
    ];
    for (const content of cases) {
      const scratch = makeSkillRepo(content);
      try {
        const rec = createRecorder();
        expect(
          await runCli({
            argv: ["publish-skill", "validate", "--skill", "slop-contributor", "--json"],
            commands,
            rootDir: scratch,
            cwd: scratch,
            io: rec.io,
          }),
        ).toBe(0);
        const parsed = JSON.parse(rec.out()) as {
          readonly ok: boolean;
          readonly data: { readonly skills: readonly { readonly name: string }[] };
        };
        expect(parsed.ok).toBe(true);
        expect(parsed.data.skills[0]).toMatchObject({ name: "slop-contributor" });
      } finally {
        fs.rmSync(scratch, { recursive: true, force: true });
      }
    }
  });

  test("still rejects a closing delimiter with other text after it", async () => {
    const scratch = makeSkillRepo(
      '---\nname: slop-contributor\ndescription: "Valid contributor skill"\n---extra\n',
    );
    try {
      const rec = createRecorder();
      expect(
        await runCli({
          argv: ["publish-skill", "validate", "--skill", "slop-contributor", "--json"],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: rec.io,
        }),
      ).toBe(1);
      expect(rec.out()).toContain("Invalid frontmatter closing delimiter.");
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
