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
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-publish-multiline-"));
  execFileSync("git", ["-c", "init.defaultBranch=main", "init", "-q"], { cwd: scratch });
  execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: scratch });
  execFileSync("git", ["config", "user.name", "Test"], { cwd: scratch });
  fs.mkdirSync(path.join(scratch, "skills", "slop-contributor"), { recursive: true });
  fs.writeFileSync(path.join(scratch, "skills", "slop-contributor", "SKILL.md"), skillContent);
  execFileSync("git", ["add", "-A"], { cwd: scratch });
  execFileSync("git", ["commit", "-q", "-m", "init"], { cwd: scratch });
  return scratch;
}

describe("publish-skill multiline YAML frontmatter scalars", () => {
  test("validates folded, literal, plain-continuation and quoted-multiline descriptions", async () => {
    const cases = [
      {
        content:
          "---\nname: slop-contributor\ndescription: >\n  Contribute to a registered project\n  through slop.cash.\n---\n\n# Slop\n",
        description: "Contribute to a registered project through slop.cash.",
        author: null,
        version: null,
      },
      {
        content:
          "---\nname: slop-contributor\ndescription: |-\n  Line one\n  Line two\n---\n\n# Slop\n",
        description: "Line one\nLine two",
        author: null,
        version: null,
      },
      {
        content:
          "---\nname: slop-contributor\ndescription: Contribute to a registered project\n  through slop.cash.\n---\n\n# Slop\n",
        description: "Contribute to a registered project through slop.cash.",
        author: null,
        version: null,
      },
      {
        content:
          "---\nname: slop-contributor\ndescription: 'Contribute to a project\n  through slop.cash.'\n---\n\n# Slop\n",
        description: "Contribute to a project through slop.cash.",
        author: null,
        version: null,
      },
      {
        content:
          '---\nname: slop-contributor\ndescription: >\n  First para\n\n  Second para\nmetadata:\n  author: >-\n    Jane\n    Doe\n  version: "1"\n---\n\n# Slop\n',
        description: "First para\nSecond para",
        author: "Jane Doe",
        version: "1",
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
          description: entry.description,
          author: entry.author,
          version: entry.version,
        });
      } finally {
        fs.rmSync(scratch, { recursive: true, force: true });
      }
    }
  });

  test("still rejects a stray indented line after a closed quoted value", async () => {
    const scratch = makeSkillRepo(
      '---\nname: slop-contributor\ndescription: "Valid contributor skill"\n  stray indented\n---\n',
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
      expect(rec.out()).toContain("Unexpected indented frontmatter line: stray indented");
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
