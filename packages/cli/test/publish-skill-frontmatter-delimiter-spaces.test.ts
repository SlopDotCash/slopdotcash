import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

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

async function validate(content: string): Promise<{ readonly code: number; readonly out: string }> {
  const scratch = makeSkillRepo(content);
  try {
    let out = "";
    const io: CliIo = {
      writeOut: (text) => {
        out += text;
      },
      writeErr: (text) => {
        out += text;
      },
    };
    const code = await runCli({
      argv: ["publish-skill", "validate", "--skill", "slop-contributor", "--json"],
      commands,
      rootDir: scratch,
      cwd: scratch,
      io,
    });
    return { code, out };
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}

describe("publish-skill frontmatter delimiter spaces", () => {
  test("validates delimiters carrying trailing spaces or tabs", async () => {
    const cases = [
      '--- \nname: slop-contributor\ndescription: "Valid contributor skill"\n---\n',
      '---\nname: slop-contributor\ndescription: "Valid contributor skill"\n--- \n',
      '---\r\nname: slop-contributor\r\ndescription: "Valid contributor skill"\r\n---\t\r\n',
      '---\nname: slop-contributor\ndescription: "Valid contributor skill"\n---  ',
    ];
    for (const content of cases) {
      const result = await validate(content);
      expect(result.code).toBe(0);
      expect(result.out).toContain('"ok": true');
    }
  });

  test("still rejects a closing delimiter carrying other text", async () => {
    const result = await validate(
      '---\nname: slop-contributor\ndescription: "Valid contributor skill"\n--- extra\n',
    );
    expect(result.code).toBe(1);
    expect(result.out).toContain("Invalid frontmatter closing delimiter.");
  });
});
