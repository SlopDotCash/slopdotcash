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

describe("pr-gate base tree with a broken node_modules symlink", () => {
  test("does not crash with EEXIST when the archived base already has a dangling node_modules link", async () => {
    const repo = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-pr-gate-broken-link-"));
    try {
      const git = (...args: string[]) => execFileSync("git", args, { cwd: repo, stdio: "ignore" });
      git("-c", "init.defaultBranch=develop", "init", "-q");
      git("config", "user.email", "test@example.com");
      git("config", "user.name", "Test");
      fs.writeFileSync(path.join(repo, "package.json"), JSON.stringify({ name: "probe", private: true }));
      fs.symlinkSync("missing-target", path.join(repo, "node_modules"));
      git("add", "-A");
      git("commit", "-q", "-m", "base");
      fs.rmSync(path.join(repo, "node_modules"));
      fs.mkdirSync(path.join(repo, "node_modules"));

      const rec = createRecorder();
      const code = await runCli({ argv: ["pr-gate", "--base", "HEAD", "--json"], commands, rootDir: repo, cwd: repo, io: rec.io });
      expect(code).toBe(0);
      const payload = JSON.parse(rec.out()) as { readonly ok: boolean; readonly data: { readonly added: readonly unknown[] } };
      expect(payload.ok).toBe(true);
      expect(payload.data.added).toEqual([]);
    } finally {
      fs.rmSync(repo, { recursive: true, force: true });
    }
  });

  test("still links the head install into a base tree that has no node_modules at all", async () => {
    const repo = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-pr-gate-clean-link-"));
    try {
      const git = (...args: string[]) => execFileSync("git", args, { cwd: repo, stdio: "ignore" });
      git("-c", "init.defaultBranch=develop", "init", "-q");
      git("config", "user.email", "test@example.com");
      git("config", "user.name", "Test");
      fs.writeFileSync(path.join(repo, "package.json"), JSON.stringify({ name: "probe", private: true }));
      git("add", "-A");
      git("commit", "-q", "-m", "base");
      fs.mkdirSync(path.join(repo, "node_modules"));

      const rec = createRecorder();
      const code = await runCli({ argv: ["pr-gate", "--base", "HEAD", "--json"], commands, rootDir: repo, cwd: repo, io: rec.io });
      expect(code).toBe(0);
      const payload = JSON.parse(rec.out()) as { readonly ok: boolean };
      expect(payload.ok).toBe(true);
    } finally {
      fs.rmSync(repo, { recursive: true, force: true });
    }
  });
});
