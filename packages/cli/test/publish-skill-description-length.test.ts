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

function makeSkillRepo(description: string): string {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-publish-description-"));
  execFileSync("git", ["-c", "init.defaultBranch=main", "init", "-q"], { cwd: scratch });
  execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: scratch });
  execFileSync("git", ["config", "user.name", "Test"], { cwd: scratch });
  fs.mkdirSync(path.join(scratch, "skills", "slop-contributor"), { recursive: true });
  fs.writeFileSync(
    path.join(scratch, "skills", "slop-contributor", "SKILL.md"),
    `---\nname: slop-contributor\ndescription: ${description}\n---\n\n# Skill\n`,
  );
  execFileSync("git", ["add", "-A"], { cwd: scratch });
  execFileSync("git", ["commit", "-q", "-m", "init"], { cwd: scratch });
  return scratch;
}

async function validate(description: string): Promise<{ readonly code: number; readonly out: string }> {
  const scratch = makeSkillRepo(description);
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

describe("publish-skill description length", () => {
  test("counts astral characters once against the 1024-character limit", async () => {
    for (const description of ["🐌".repeat(513), "🐌".repeat(1024)]) {
      const { code, out } = await validate(description);
      expect(code).toBe(0);
      expect(JSON.parse(out) as { readonly ok: boolean }).toMatchObject({ ok: true });
    }
  });

  test("still refuses a description over 1024 characters and reports the character count", async () => {
    for (const description of ["🐌".repeat(1025), "a".repeat(1025)]) {
      const { code, out } = await validate(description);
      expect(code).toBe(1);
      expect(out).toContain("Description is too long (1025 characters; max 1024).");
    }
  });
});
