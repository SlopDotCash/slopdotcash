import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

function createRecorder(): { readonly io: CliIo; readonly out: () => string } {
  const stdout: string[] = [];
  return {
    io: { writeOut: (text) => { stdout.push(text); }, writeErr: () => undefined },
    out: () => stdout.join(""),
  };
}

function makeSkillRepo(description: string): string {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-publish-description-"));
  execFileSync("git", ["-c", "init.defaultBranch=main", "init", "-q"], { cwd: scratch });
  execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: scratch });
  execFileSync("git", ["config", "user.name", "Test"], { cwd: scratch });
  fs.mkdirSync(path.join(scratch, "skills", "slop"), { recursive: true });
  fs.writeFileSync(path.join(scratch, "skills", "slop", "SKILL.md"), `---\nname: slop\ndescription: ${description}\n---\nbody\n`);
  execFileSync("git", ["add", "-A"], { cwd: scratch });
  execFileSync("git", ["commit", "-q", "-m", "init"], { cwd: scratch });
  return scratch;
}

describe("publish-skill description length", () => {
  test("counts a description in characters, so astral characters count once each", async () => {
    const scratch = makeSkillRepo("😀".repeat(600));
    try {
      const rec = createRecorder();
      expect(
        await runCli({
          argv: ["publish-skill", "validate", "--skill", "slop", "--json"],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: rec.io,
        }),
      ).toBe(0);
      expect(rec.out()).toContain('"ok": true');
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }

    const tooLong = makeSkillRepo("a".repeat(1025));
    try {
      const rec = createRecorder();
      expect(
        await runCli({
          argv: ["publish-skill", "validate", "--skill", "slop", "--json"],
          commands,
          rootDir: tooLong,
          cwd: tooLong,
          io: rec.io,
        }),
      ).toBe(1);
      expect(rec.out()).toContain("Description is too long (1025 characters; max 1024).");
    } finally {
      fs.rmSync(tooLong, { recursive: true, force: true });
    }
  });
});
