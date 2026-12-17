import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

function createRecorder(): { readonly io: CliIo; readonly out: () => string } {
  const stdout: string[] = [];
  return {
    io: {
      writeOut: (text) => {
        stdout.push(text);
      },
      writeErr: () => undefined,
    },
    out: () => stdout.join(""),
  };
}

function writeSkillFixture(scratch: string): void {
  execFileSync("git", ["-c", "init.defaultBranch=main", "init", "-q"], { cwd: scratch });
  execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: scratch });
  execFileSync("git", ["config", "user.name", "Test"], { cwd: scratch });
  fs.mkdirSync(path.join(scratch, "skills", "slop-contributor"), { recursive: true });
  fs.writeFileSync(
    path.join(scratch, "skills", "slop-contributor", "SKILL.md"),
    '---\nname: slop-contributor\ndescription: "Valid contributor skill"\n---\n\n# Slop\n',
  );
  execFileSync("git", ["add", "-A"], { cwd: scratch });
  execFileSync("git", ["commit", "-q", "-m", "init"], { cwd: scratch });
}

describe("publish-skill package symbolic links", () => {
  test("refuses to package through a symlinked SKILL.md instead of overwriting its target", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-publish-package-symlink-"));
    try {
      writeSkillFixture(scratch);
      const victim = path.join(scratch, "victim.txt");
      fs.writeFileSync(victim, "sentinel\n");
      const out = path.join(scratch, "out");
      fs.mkdirSync(path.join(out, "slop-contributor"), { recursive: true });
      fs.symlinkSync(victim, path.join(out, "slop-contributor", "SKILL.md"));

      const recorder = createRecorder();
      const code = await runCli({
        argv: ["publish-skill", "package", "--skill", "slop-contributor", "--out", out, "--json"],
        commands,
        rootDir: scratch,
        cwd: scratch,
        io: recorder.io,
      });

      expect(code).toBe(1);
      expect(recorder.out()).toContain("symbolic link");
      expect(fs.readFileSync(victim, "utf8")).toBe("sentinel\n");
      expect(fs.existsSync(path.join(out, "slop-contributor", "PROVENANCE.json"))).toBe(false);
      expect(fs.existsSync(path.join(out, "index.json"))).toBe(false);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

  test("still packages normally into a fresh output directory", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-publish-package-fresh-"));
    try {
      writeSkillFixture(scratch);
      const out = path.join(scratch, "out");
      const recorder = createRecorder();
      const code = await runCli({
        argv: ["publish-skill", "package", "--skill", "slop-contributor", "--out", out, "--json"],
        commands,
        rootDir: scratch,
        cwd: scratch,
        io: recorder.io,
      });

      expect(code).toBe(0);
      expect(fs.existsSync(path.join(out, "slop-contributor", "SKILL.md"))).toBe(true);
      expect(fs.existsSync(path.join(out, "index.json"))).toBe(true);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
