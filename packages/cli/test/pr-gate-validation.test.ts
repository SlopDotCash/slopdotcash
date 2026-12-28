import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

function createRecorder(): {
  readonly io: CliIo;
  readonly out: () => string;
  readonly err: () => string;
} {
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

function resolveGitBinary(): string {
  const pathEnv = process.env.PATH ?? "";
  for (const entry of pathEnv.split(path.delimiter)) {
    if (!entry) continue;
    const candidate = path.join(entry, process.platform === "win32" ? "git.exe" : "git");
    try {
      fs.accessSync(candidate, fs.constants.X_OK);
      return candidate;
    } catch {
      continue;
    }
  }
  throw new Error("git executable not found on PATH");
}

function createPrGateRepo(): string {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-pr-gate-validation-"));
  const git = (...args: string[]) => execFileSync("git", args, { cwd: repo, stdio: "ignore" });
  git("-c", "init.defaultBranch=develop", "init", "-q");
  git("config", "user.email", "test@example.com");
  git("config", "user.name", "Test");
  fs.writeFileSync(path.join(repo, "package.json"), JSON.stringify({ name: "probe", private: true, type: "module" }));
  fs.mkdirSync(path.join(repo, "spec"), { recursive: true });
  fs.writeFileSync(
    path.join(repo, "spec", "index.md"),
    "# Probe\n\n## Story: Count\n\nA count starts at one.\n\n### A count is positive\n\n```quint\npure def positive(n: int): bool = n > 0\n```\n",
  );
  fs.mkdirSync(path.join(repo, "src"), { recursive: true });
  fs.writeFileSync(path.join(repo, "src", "count.ts"), "export const count = 1;\n");
  fs.mkdirSync(path.join(repo, "test"), { recursive: true });
  fs.writeFileSync(
    path.join(repo, "test", "count.test.ts"),
    'import { expect, it } from "vitest";\nimport { count } from "../src/count.ts";\n\nit(\'counts (spec/index.md, "Story: Count")\', () => {\n  expect(count).toBe(1);\n});\n',
  );
  git("add", "-A");
  git("commit", "-q", "-m", "base");
  git("update-ref", "refs/remotes/origin/develop", "HEAD");
  return repo;
}

describe("pr-gate positional, --base, and git --end-of-options validation", () => {
  test("refuses unexpected positional arguments with exit code 2 instead of silently ignoring them", async () => {
    const repo = createPrGateRepo();
    try {
      for (const [argv, unexpected] of [
        [["pr-gate", "origin/develop", "--json"], "origin/develop"],
        [["pr-gate", "", "--json"], ""],
        [["pr-gate", "--base", "HEAD", "extra", "--json"], "extra"],
        [["pr-gate", "--json", "--", "--not-a-flag"], "--not-a-flag"],
      ] as const) {
        const rec = createRecorder();
        const code = await runCli({ argv: [...argv], commands, rootDir: repo, cwd: repo, io: rec.io });
        expect(code).toBe(2);
        expect(JSON.parse(rec.out()) as unknown).toEqual({
          ok: false,
          command: "pr-gate",
          error: `Unexpected positional argument "${unexpected}". Pass --base <rev> instead.`,
        });
      }
      expect(fs.existsSync(path.join(repo, ".cache"))).toBe(false);
    } finally {
      fs.rmSync(repo, { recursive: true, force: true });
    }
  });

  test("refuses leading-dash --base values with exit code 2 before invoking git", async () => {
    const repo = createPrGateRepo();
    const injectedPath = path.join(repo, "injected-diff-output");
    try {
      for (const argv of [
        ["pr-gate", "--base", "-", "--json"],
        ["pr-gate", "--base=-HEAD", "--json"],
        ["pr-gate", `--base=--output=${injectedPath}`, "--json"],
        ["pr-gate", "--base", "  --disambiguate=0000  ", "--json"],
        ["pr-gate", "--json", "--base=--all"],
      ] as const) {
        const rec = createRecorder();
        const code = await runCli({ argv: [...argv], commands, rootDir: repo, cwd: repo, io: rec.io });
        expect(code).toBe(2);
        expect(JSON.parse(rec.out()) as unknown).toEqual({
          ok: false,
          command: "pr-gate",
          error: '--base must not start with "-".',
        });
      }

      const textModeRec = createRecorder();
      expect(await runCli({ argv: ["pr-gate", "--base=--show-toplevel"], commands, rootDir: repo, cwd: repo, io: textModeRec.io })).toBe(2);
      expect(textModeRec.err()).toBe('error: --base must not start with "-".\n');
      expect(fs.existsSync(injectedPath)).toBe(false);
      expect(fs.existsSync(path.join(repo, ".cache"))).toBe(false);
    } finally {
      fs.rmSync(repo, { recursive: true, force: true });
    }
  });

  test("refuses negated range --base values such as ^HEAD during base resolution before creating .cache/pr-gate", async () => {
    const repo = createPrGateRepo();
    try {
      const rec = createRecorder();
      const code = await runCli({ argv: ["pr-gate", "--base", "^HEAD", "--json"], commands, rootDir: repo, cwd: repo, io: rec.io });
      expect(code).toBe(2);
      const payload = JSON.parse(rec.out()) as { readonly ok: boolean; readonly command: string; readonly error?: string };
      expect(payload.ok).toBe(false);
      expect(payload.command).toBe("pr-gate");
      expect(payload.error?.startsWith("cannot resolve the base:")).toBe(true);
      expect(fs.existsSync(path.join(repo, ".cache"))).toBe(false);
    } finally {
      fs.rmSync(repo, { recursive: true, force: true });
    }
  });

  test("passes --end-of-options to git rev-parse, git archive, and git diff while following renames on a real repository", async () => {
    const repo = createPrGateRepo();
    const shimDir = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-git-shim-"));
    const realGit = resolveGitBinary();
    const logFile = path.join(shimDir, "git-calls.jsonl");
    const shimScript = path.join(shimDir, "git-shim.cjs");
    const wrapperPath = path.join(shimDir, "git");
    fs.writeFileSync(
      shimScript,
      [
        'const { spawnSync } = require("node:child_process");',
        'const fs = require("node:fs");',
        "const args = process.argv.slice(2);",
        `fs.appendFileSync(${JSON.stringify(logFile)}, \`\${JSON.stringify(args)}\\n\`);`,
        `const res = spawnSync(${JSON.stringify(realGit)}, args, { stdio: "inherit" });`,
        "process.exit(res.status ?? 1);",
        "",
      ].join("\n"),
    );
    fs.writeFileSync(
      wrapperPath,
      `#!/bin/sh\nexec "${process.execPath}" "${shimScript}" "$@"\n`,
      { mode: 0o755 },
    );

    const git = (...args: string[]) => execFileSync(realGit, args, { cwd: repo, stdio: "ignore" });
    fs.writeFileSync(
      path.join(repo, "test", "legacy-uncited.test.ts"),
      'import { expect, it } from "vitest";\nimport { count } from "../src/count.ts";\n\nit("legacy uncited", () => {\n  expect(count).toBe(1);\n});\n',
    );
    git("add", "-A");
    git("commit", "-q", "-m", "with-legacy");
    git("update-ref", "refs/remotes/origin/develop", "HEAD");
    const baseSha = execFileSync(realGit, ["rev-parse", "HEAD"], { cwd: repo, encoding: "utf8" }).trim();
    git("mv", "test/legacy-uncited.test.ts", "test/renamed-uncited.test.ts");
    git("commit", "-q", "-m", "rename-legacy");

    const prevPath = process.env.PATH;
    try {
      process.env.PATH = `${shimDir}${path.delimiter}${prevPath ?? ""}`;

      const explicitRec = createRecorder();
      const explicitCode = await runCli({
        argv: ["pr-gate", "--base", "HEAD~1", "--json"],
        commands,
        rootDir: repo,
        cwd: repo,
        io: explicitRec.io,
      });
      const explicitPayload = JSON.parse(explicitRec.out()) as {
        readonly ok: boolean;
        readonly data: { readonly base: string; readonly added: readonly unknown[] };
      };
      expect(explicitCode).toBe(0);
      expect(explicitPayload.ok).toBe(true);
      expect(explicitPayload.data.base).toBe(baseSha);
      expect(explicitPayload.data.added).toEqual([]);

      const defaultRec = createRecorder();
      const defaultCode = await runCli({
        argv: ["pr-gate", "--json"],
        commands,
        rootDir: repo,
        cwd: repo,
        io: defaultRec.io,
      });
      expect(defaultCode).toBe(0);

      const calls = fs
        .readFileSync(logFile, "utf8")
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line) as readonly string[]);

      const revParseCalls = calls.filter((args) => args[0] === "rev-parse");
      const archiveCalls = calls.filter((args) => args[0] === "archive");
      const diffCalls = calls.filter((args) => args[0] === "diff");

      expect(revParseCalls).toEqual([
        ["rev-parse", "--verify", "--end-of-options", "HEAD~1^{commit}"],
        ["rev-parse", "--verify", "--end-of-options", `${baseSha}^{commit}`],
      ]);
      expect(archiveCalls.length).toBe(2);
      for (const args of archiveCalls) {
        expect(args.slice(-2)).toEqual(["--end-of-options", baseSha]);
      }
      expect(diffCalls).toEqual([
        ["diff", "-M", "--name-status", "-z", "--end-of-options", baseSha],
        ["diff", "-M", "--name-status", "-z", "--end-of-options", baseSha],
      ]);
    } finally {
      if (prevPath === undefined) delete process.env.PATH;
      else process.env.PATH = prevPath;
      fs.rmSync(shimDir, { recursive: true, force: true });
      fs.rmSync(repo, { recursive: true, force: true });
    }
  });

  test("does not link installs through a base workspace symlink that escapes the scratch tree", async () => {
    const repo = createPrGateRepo();
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-pr-gate-outside-"));
    const git = (...args: string[]) => execFileSync("git", args, { cwd: repo, stdio: "ignore" });
    try {
      fs.writeFileSync(path.join(repo, "pnpm-workspace.yaml"), "packages:\n  - 'packages/*'\n");
      fs.mkdirSync(path.join(repo, "packages"));
      fs.symlinkSync(outside, path.join(repo, "packages", "foo"));
      git("add", "-A");
      git("commit", "-q", "-m", "base with escaping workspace symlink");
      git("update-ref", "refs/remotes/origin/develop", "HEAD");
      fs.rmSync(path.join(repo, "packages", "foo"));
      fs.mkdirSync(path.join(repo, "packages", "foo", "node_modules"), { recursive: true });
      fs.writeFileSync(path.join(repo, "packages", "foo", "package.json"), JSON.stringify({ name: "foo", private: true }));
      const rec = createRecorder();
      await runCli({ argv: ["pr-gate", "--json"], commands, rootDir: repo, cwd: repo, io: rec.io });
      expect(fs.existsSync(path.join(outside, "node_modules"))).toBe(false);
    } finally {
      fs.rmSync(repo, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });

  test("skips a dangling node_modules symlink in the base tree instead of throwing EEXIST", async () => {
    const repo = createPrGateRepo();
    const git = (...args: string[]) => execFileSync("git", args, { cwd: repo, stdio: "ignore" });
    try {
      fs.symlinkSync(path.join(os.tmpdir(), "slop-cli-pr-gate-missing-target"), path.join(repo, "node_modules"));
      git("add", "-A");
      git("commit", "-q", "-m", "base with dangling node_modules symlink");
      git("update-ref", "refs/remotes/origin/develop", "HEAD");
      fs.rmSync(path.join(repo, "node_modules"));
      fs.mkdirSync(path.join(repo, "node_modules"));
      const rec = createRecorder();
      const code = await runCli({ argv: ["pr-gate", "--json"], commands, rootDir: repo, cwd: repo, io: rec.io });
      expect(typeof code).toBe("number");
      expect(rec.err()).not.toContain("EEXIST");
    } finally {
      fs.rmSync(repo, { recursive: true, force: true });
    }
  });
});
