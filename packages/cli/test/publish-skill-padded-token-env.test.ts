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

describe("publish-skill padded --token-env", () => {
  test("publishes with the token the padded --token-env names instead of calling it invalid", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-publish-padded-token-env-"));
    const prevToken = process.env.SLOP_TEST_PADDED_TOKEN;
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
      process.env.SLOP_TEST_PADDED_TOKEN = "padded-token-secret";

      const padded = createRecorder();
      expect(
        await runCli({
          argv: [
            "publish-skill",
            "publish",
            "--skill",
            "slop-contributor",
            "--registry",
            "clawhub",
            "--token-env",
            " SLOP_TEST_PADDED_TOKEN ",
            "--dry-run",
            "--json",
          ],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: padded.io,
        }),
      ).toBe(0);
      const payload = JSON.parse(padded.out()) as {
        readonly ok: boolean;
        readonly data: { readonly tokenEnv: string; readonly tokenPresent: boolean };
      };
      expect(payload.ok).toBe(true);
      expect(payload.data.tokenEnv).toBe("SLOP_TEST_PADDED_TOKEN");
      expect(payload.data.tokenPresent).toBe(true);
      expect(padded.out()).not.toContain("padded-token-secret");

      const invalid = createRecorder();
      expect(
        await runCli({
          argv: [
            "publish-skill",
            "publish",
            "--skill",
            "slop-contributor",
            "--registry",
            "clawhub",
            "--token-env",
            " not-a-var ",
            "--dry-run",
            "--json",
          ],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: invalid.io,
        }),
      ).toBe(2);
      expect(JSON.parse(invalid.out()) as unknown).toEqual({
        ok: false,
        command: "publish-skill",
        error: 'Invalid --token-env "not-a-var". Expected an uppercase environment variable name.',
      });
    } finally {
      if (prevToken === undefined) delete process.env.SLOP_TEST_PADDED_TOKEN;
      else process.env.SLOP_TEST_PADDED_TOKEN = prevToken;
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
