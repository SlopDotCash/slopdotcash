import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

function createRecorder(): { readonly io: CliIo; readonly out: () => string; readonly err: () => string } {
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
    err: () => stderr.join(""),
  };
}

describe("publish-skill padded --skill", () => {
  test("validates the skill a padded --skill names instead of calling it unknown", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-publish-padded-skill-"));
    try {
      fs.mkdirSync(path.join(scratch, "skills", "slop-contributor"), { recursive: true });
      fs.writeFileSync(
        path.join(scratch, "skills", "slop-contributor", "SKILL.md"),
        '---\nname: slop-contributor\ndescription: "Valid contributor skill"\n---\n\n# Slop\n',
      );
      execFileSync("git", ["-c", "init.defaultBranch=main", "init", "-q"], { cwd: scratch });
      execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: scratch });
      execFileSync("git", ["config", "user.name", "Test"], { cwd: scratch });
      execFileSync("git", ["add", "-A"], { cwd: scratch });
      execFileSync("git", ["commit", "-q", "-m", "init"], { cwd: scratch });

      const padded = createRecorder();
      expect(
        await runCli({
          argv: ["publish-skill", "validate", "--skill", " slop-contributor ", "--json"],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: padded.io,
        }),
      ).toBe(0);
      const payload = JSON.parse(padded.out()) as {
        readonly ok: boolean;
        readonly data: { readonly skills: readonly { readonly name: string }[] };
      };
      expect(payload.ok).toBe(true);
      expect(payload.data.skills.map((skill) => skill.name)).toEqual(["slop-contributor"]);

      const unknown = createRecorder();
      expect(
        await runCli({
          argv: ["publish-skill", "validate", "--skill", " nope ", "--json"],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: unknown.io,
        }),
      ).toBe(2);
      expect(JSON.parse(unknown.out()) as unknown).toEqual({
        ok: false,
        command: "publish-skill",
        error: 'Unknown skill "nope". Expected slop-contributor, slop, slop-maintainer, or all.',
      });
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
