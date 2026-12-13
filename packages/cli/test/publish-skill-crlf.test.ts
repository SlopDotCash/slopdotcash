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
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-publish-crlf-"));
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

describe("publish-skill CRLF frontmatter parsing", () => {
  test("validates CRLF-delimited SKILL.md frontmatter including EOF closing delimiter", async () => {
    const cases = [
      {
        content:
          '---\r\nname: slop-contributor\r\ndescription: "Valid contributor skill"\r\nmetadata:\r\n  author: slopdotcash\r\n  version: "1.0.0"\r\n---\r\n\r\n# Slop\r\n',
        author: "slopdotcash",
        version: "1.0.0",
      },
      {
        content: '---\r\nname: slop-contributor\r\ndescription: "Valid contributor skill"\r\n---',
        author: null,
        version: null,
      },
      {
        content: '--- \nname: slop-contributor\ndescription: "Valid contributor skill"\n--- # done\n\n# Slop\n',
        author: null,
        version: null,
      },
      {
        content: '--- # skill\r\nname: slop-contributor\r\ndescription: "Valid contributor skill"\r\n---\r\n',
        author: null,
        version: null,
      },
    ];

    for (const entry of cases) {
      const scratch = makeSkillRepo(entry.content);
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
          readonly data: {
            readonly skills: readonly {
              readonly name: string;
              readonly description: string;
              readonly author: string | null;
              readonly version: string | null;
            }[];
          };
        };
        expect(parsed.ok).toBe(true);
        expect(parsed.data.skills[0]).toMatchObject({
          name: "slop-contributor",
          description: "Valid contributor skill",
          author: entry.author,
          version: entry.version,
        });
      } finally {
        fs.rmSync(scratch, { recursive: true, force: true });
      }
    }
  });

  test("still rejects invalid CRLF closing delimiters", async () => {
    const cases = [
      {
        content: '---\r\nname: slop-contributor\r\ndescription: "Valid contributor skill"\r\n---extra\r\n',
        message: "Invalid frontmatter closing delimiter.",
      },
      {
        content: '---# skill\nname: slop-contributor\ndescription: "Valid contributor skill"\n---\n',
        message: "No YAML frontmatter found.",
      },
      {
        content: '---\nname: slop-contributor\ndescription: "Valid contributor skill"\n---# done\n',
        message: "Invalid frontmatter closing delimiter.",
      },
    ];
    for (const entry of cases) {
      const scratch = makeSkillRepo(entry.content);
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
        expect(rec.out()).toContain(entry.message);
      } finally {
        fs.rmSync(scratch, { recursive: true, force: true });
      }
    }
  });
});
