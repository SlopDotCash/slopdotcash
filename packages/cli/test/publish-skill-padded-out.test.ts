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

describe("publish-skill padded --out", () => {
  test("packages into the directory a padded --out names, without spaces in its name", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-publish-padded-out-"));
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

      const recorder = createRecorder();
      const code = await runCli({
        argv: ["publish-skill", "package", "--skill", "slop-contributor", "--out", " packaged ", "--json"],
        commands,
        rootDir: scratch,
        cwd: scratch,
        io: recorder.io,
      });
      expect(code).toBe(0);
      const parsed = JSON.parse(recorder.out()) as {
        readonly ok: boolean;
        readonly data?: { readonly outDir?: string };
      };
      expect(parsed.ok).toBe(true);
      expect(parsed.data?.outDir).toBe(path.join(scratch, "packaged"));
      expect(fs.existsSync(path.join(scratch, " packaged "))).toBe(false);
      expect(fs.readdirSync(path.join(scratch, "packaged")).length).toBeGreaterThan(0);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
