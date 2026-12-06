import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

function createRecorder(): { readonly io: CliIo; readonly out: () => string } {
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
  };
}

const refusal = "--base must not be empty. Pass a commit, tag or branch, or omit it to compare with the merge-base with origin/develop.";

function scratchRepo(): string {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-pr-gate-base-"));
  const git = (...args: string[]) => execFileSync("git", args, { cwd: scratch, stdio: "ignore" });
  git("-c", "init.defaultBranch=main", "init", "-q");
  git("config", "user.email", "test@example.com");
  git("config", "user.name", "Test");
  fs.writeFileSync(path.join(scratch, "package.json"), JSON.stringify({ name: "probe", private: true, type: "module" }));
  fs.mkdirSync(path.join(scratch, "spec"), { recursive: true });
  fs.writeFileSync(
    path.join(scratch, "spec/index.md"),
    "# Probe\n\n## Story: Count\n\nA count starts at one.\n\n### A count is positive\n\n```quint\npure def positive(n: int): bool = n > 0\n```\n",
  );
  fs.mkdirSync(path.join(scratch, "src"), { recursive: true });
  fs.writeFileSync(path.join(scratch, "src/count.ts"), "export const count = 1;\n");
  fs.mkdirSync(path.join(scratch, "test"), { recursive: true });
  fs.writeFileSync(
    path.join(scratch, "test/count.test.ts"),
    'import { expect, it } from "vitest";\nimport { count } from "../src/count.ts";\n\nit(\'counts (spec/index.md, "Story: Count")\', () => {\n  expect(count).toBe(1);\n});\n',
  );
  git("add", "-A");
  git("commit", "-q", "-m", "base");
  return scratch;
}

describe("pr-gate --base validation", () => {
  for (const [argv, form] of [
    [["pr-gate", "--base", "", "--json"], "empty"],
    [["pr-gate", "--base=  ", "--json"], "spaces"],
    [["pr-gate", "--base", "\t", "--json"], "tab"],
  ] as const) {
    test(`"${argv.join(" ")}" (${form}) refuses with exit code 2 before touching git`, async () => {
      const scratch = scratchRepo();
      try {
        const rec = createRecorder();
        expect(await runCli({ argv: [...argv], commands, rootDir: scratch, cwd: scratch, io: rec.io })).toBe(2);
        expect(JSON.parse(rec.out()) as unknown).toEqual({ ok: false, command: "pr-gate", error: refusal });
        expect(fs.existsSync(path.join(scratch, ".cache"))).toBe(false);
      } finally {
        fs.rmSync(scratch, { recursive: true, force: true });
      }
    });
  }

  test('"pr-gate --base \\u0020HEAD\\u0020" resolves the trimmed revision and gates it on a real repository', async () => {
    const scratch = scratchRepo();
    try {
      const rec = createRecorder();
      const code = await runCli({ argv: ["pr-gate", "--base", " HEAD ", "--json"], commands, rootDir: scratch, cwd: scratch, io: rec.io });
      const payload = JSON.parse(rec.out()) as { readonly ok: boolean; readonly command: string; readonly error?: string; readonly data?: { readonly base?: string; readonly added?: readonly unknown[] } };
      const head = execFileSync("git", ["rev-parse", "HEAD"], { cwd: scratch, encoding: "utf8" }).trim();
      expect([code, payload.ok, payload.command, payload.error, payload.data?.base, payload.data?.added]).toEqual([0, true, "pr-gate", undefined, head, []]);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
