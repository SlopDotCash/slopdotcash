import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

function createRecorder(): { readonly io: CliIo; readonly out: () => string; readonly err: () => string } {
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
    err: () => stderr.join(""),
  };
}

describe("publish-skill frontmatter plain scalars", () => {
  test("refuses an unquoted description containing ': ', which no YAML parser can load, and accepts the quoted spelling", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-publish-plain-colon-"));
    try {
      fs.mkdirSync(path.join(scratch, "skills", "slop-contributor"), { recursive: true });
      const skillFile = path.join(scratch, "skills", "slop-contributor", "SKILL.md");
      fs.writeFileSync(skillFile, "---\nname: slop-contributor\ndescription: Use: this skill\n---\n\n# Slop\n");
      execFileSync("git", ["-c", "init.defaultBranch=main", "init", "-q"], { cwd: scratch });
      execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: scratch });
      execFileSync("git", ["config", "user.name", "Test"], { cwd: scratch });
      execFileSync("git", ["add", "-A"], { cwd: scratch });
      execFileSync("git", ["commit", "-q", "-m", "init"], { cwd: scratch });

      const refused = createRecorder();
      expect(
        await runCli({
          argv: ["publish-skill", "validate", "--skill", "slop-contributor", "--json"],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: refused.io,
        }),
      ).not.toBe(0);
      expect(refused.out() + refused.err()).toContain('Invalid frontmatter value for "description"');

      fs.writeFileSync(skillFile, '---\nname: slop-contributor\ndescription: "Use: this skill"\n---\n\n# Slop\n');
      const accepted = createRecorder();
      expect(
        await runCli({
          argv: ["publish-skill", "validate", "--skill", "slop-contributor", "--json"],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: accepted.io,
        }),
      ).toBe(0);
      expect(accepted.out()).toContain("Use: this skill");
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
