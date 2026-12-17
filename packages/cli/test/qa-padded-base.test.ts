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

describe("qa padded --base", () => {
  test("diffs against the base a padded --base names, and still refuses blank and leading-dash bases", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-qa-padded-base-"));
    try {
      const git = (...args: string[]) => execFileSync("git", args, { cwd: root, stdio: "ignore" });
      git("-c", "init.defaultBranch=develop", "init", "-q");
      git("config", "user.email", "test@example.com");
      git("config", "user.name", "Test");
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "qa-fixture", private: true, type: "module" }));
      fs.mkdirSync(path.join(root, "spec"), { recursive: true });
      fs.writeFileSync(path.join(root, "spec", "index.md"), "# Fixture\n\n## Story: Manual check\n\nChecked manually.\n");
      git("add", "-A");
      git("commit", "-q", "-m", "init");

      const padded = createRecorder();
      expect(await runCli({ argv: ["qa", "run", "--base", "  develop  "], commands, rootDir: root, cwd: root, io: padded.io })).toBe(0);
      expect(padded.out()).toContain("qa run: skipped test execution");
      expect(padded.err()).not.toContain("git diff against base ref");

      for (const argv of [
        ["qa", "plan", "--base", "  ", "--json"],
        ["qa", "run", "--base", " -R ", "--json"],
      ]) {
        const rec = createRecorder();
        expect(await runCli({ argv, commands, rootDir: root, cwd: root, io: rec.io })).toBe(2);
      }
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
