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
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-publish-duplicate-"));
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

describe("publish-skill duplicate frontmatter keys", () => {
  test("rejects a repeated top-level key instead of keeping the last value", async () => {
    const result = await validate("---\nname: first-name\ndescription: Valid skill\nname: slop-contributor\n---\n");
    expect(result.code).toBe(1);
    expect(result.out).toContain("Duplicate key in SKILL.md frontmatter: name.");
  });

  test("rejects a repeated metadata key and a repeated metadata section", async () => {
    const repeatedKey = await validate(
      "---\nname: slop-contributor\ndescription: Valid skill\nmetadata:\n  author: first\n  author: second\n---\n",
    );
    expect(repeatedKey.code).toBe(1);
    expect(repeatedKey.out).toContain("Duplicate metadata key in SKILL.md frontmatter: author.");

    const repeatedSection = await validate(
      '---\nname: slop-contributor\ndescription: Valid skill\nmetadata:\n  author: first\nmetadata:\n  version: "2.0.0"\n---\n',
    );
    expect(repeatedSection.code).toBe(1);
    expect(repeatedSection.out).toContain("Duplicate key in SKILL.md frontmatter: metadata.");
  });

  test("still accepts each key once", async () => {
    const result = await validate(
      '---\nname: slop-contributor\ndescription: Valid skill\nmetadata:\n  author: first\n  version: "1.0.0"\n---\n',
    );
    expect(result.code).toBe(0);
    expect(result.out).toContain('"name": "slop-contributor"');
  });

  test("compares decoded metadata keys, so quoted duplicates fail and colon keys pass", async () => {
    const quotedDuplicate = await validate(
      '---\nname: slop-contributor\ndescription: Valid skill\nmetadata:\n  author: first\n  "author": second\n---\n',
    );
    expect(quotedDuplicate.code).toBe(1);
    expect(quotedDuplicate.out).toContain("Duplicate metadata key in SKILL.md frontmatter: author.");

    const colonKeys = await validate(
      '---\nname: slop-contributor\ndescription: Valid skill\nmetadata:\n  "build:one": first\n  "build:two": second\n---\n',
    );
    expect(colonKeys.code).toBe(0);
    expect(colonKeys.out).toContain('"name": "slop-contributor"');
  });
});
