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

describe("qa padded --status", () => {
  test("records the status a padded --status names instead of refusing it", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-qa-padded-status-"));
    try {
      fs.writeFileSync(
        path.join(root, "package.json"),
        JSON.stringify({ name: "qa-fixture", private: true, type: "module" }),
      );
      fs.mkdirSync(path.join(root, "spec"), { recursive: true });
      fs.writeFileSync(
        path.join(root, "spec", "index.md"),
        "# Fixture\n\n## Story: Manual check\n\nChecked manually.\n",
      );
      execFileSync("git", ["-c", "init.defaultBranch=develop", "init", "-q"], { cwd: root });
      execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: root });
      execFileSync("git", ["config", "user.name", "Test"], { cwd: root });
      execFileSync("git", ["add", "-A"], { cwd: root });
      execFileSync("git", ["commit", "-q", "-m", "init"], { cwd: root });

      const padded = createRecorder();
      expect(
        await runCli({
          argv: ["qa", "record", "--story", "Manual check", "--status", " pass ", "--json"],
          commands,
          rootDir: root,
          cwd: root,
          io: padded.io,
        }),
      ).toBe(0);
      const payload = JSON.parse(padded.out()) as {
        readonly ok: boolean;
        readonly data: { readonly receipt: { readonly status: string } };
      };
      expect(payload.ok).toBe(true);
      expect(payload.data.receipt.status).toBe("pass");
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
