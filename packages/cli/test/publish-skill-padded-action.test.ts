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

describe("publish-skill padded action", () => {
  test("runs the action a padded action names", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-publish-padded-action-"));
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

      const padded = createRecorder();
      expect(
        await runCli({
          argv: ["publish-skill", " validate ", "--skill", "slop-contributor", "--json"],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: padded.io,
        }),
      ).toBe(0);
      const paddedPayload = JSON.parse(padded.out()) as { ok: boolean; command: string; data: { action: string } };
      expect(paddedPayload.ok).toBe(true);
      expect(paddedPayload.command).toBe("publish-skill");
      expect(paddedPayload.data.action).toBe("validate");

      const blank = createRecorder();
      expect(
        await runCli({
          argv: ["publish-skill", "   ", "--skill", "slop-contributor", "--json"],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: blank.io,
        }),
      ).toBe(2);
      const blankPayload = JSON.parse(blank.out()) as { ok: boolean; command: string; error: string };
      expect(blankPayload.ok).toBe(false);
      expect(blankPayload.command).toBe("publish-skill");
      expect(blankPayload.error).toBe('Unknown action "   ". Expected validate, package, or publish.');
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
