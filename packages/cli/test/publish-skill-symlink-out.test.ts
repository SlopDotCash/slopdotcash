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

describe("publish-skill package --out symlink refusal", () => {
  test("does not write through a symlinked skill directory inside --out", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-publish-symlink-out-"));
    try {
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

      const victim = path.join(scratch, "victim");
      fs.mkdirSync(victim);
      fs.writeFileSync(path.join(victim, "SKILL.md"), "SENTINEL");
      const out = path.join(scratch, "out");
      fs.mkdirSync(out);
      fs.symlinkSync(victim, path.join(out, "slop-contributor"));

      const rec = createRecorder();
      const code = await runCli({
        argv: ["publish-skill", "package", "--skill", "slop-contributor", "--out", out, "--json"],
        commands,
        rootDir: scratch,
        cwd: scratch,
        io: rec.io,
      });
      expect(code).toBe(1);
      expect(rec.out()).toContain("symlinked package path");
      expect(fs.readFileSync(path.join(victim, "SKILL.md"), "utf8")).toBe("SENTINEL");
      expect(fs.existsSync(path.join(victim, "PROVENANCE.json"))).toBe(false);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
