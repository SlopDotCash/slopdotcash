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

async function validate(scratch: string): Promise<number> {
  const io: CliIo = { writeOut: () => undefined, writeErr: () => undefined };
  return runCli({ argv: ["publish-skill", "validate", "--json"], commands, rootDir: scratch, cwd: scratch, io });
}

describe("publish-skill frontmatter delimiter comments", () => {
  test("validates frontmatter whose delimiters carry a trailing comment or spaces", async () => {
    const body = "name: slop-contributor\ndescription: Valid contributor skill\n";
    for (const content of [
      `--- # skill\n${body}---\n# Slop\n`,
      `---\n${body}--- \n# Slop\n`,
      `---\n${body}--- # end\n# Slop\n`,
      `--- # skill\r\n${body.replaceAll("\n", "\r\n")}--- # end\r\n# Slop\r\n`,
    ]) {
      const scratch = makeSkillRepo(content);
      try {
        expect(await validate(scratch)).toBe(0);
      } finally {
        fs.rmSync(scratch, { recursive: true, force: true });
      }
    }
  });

  test("still refuses delimiter lines that are not document markers", async () => {
    const body = "name: slop-contributor\ndescription: Valid contributor skill\n";
    for (const content of [`----\n${body}---\n# Slop\n`, `---\n${body}---x\n# Slop\n`, `--- junk\n${body}---\n# Slop\n`]) {
      const scratch = makeSkillRepo(content);
      try {
        expect(await validate(scratch)).toBe(1);
      } finally {
        fs.rmSync(scratch, { recursive: true, force: true });
      }
    }
  });
});
