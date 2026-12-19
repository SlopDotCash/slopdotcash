import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

function createRecorder(): { readonly io: CliIo; readonly out: () => string } {
  const stdout: string[] = [];
  return {
    io: { writeOut: (text) => { stdout.push(text); }, writeErr: () => undefined },
    out: () => stdout.join(""),
  };
}

describe("pr-gate check script args", () => {
  test("counts a nested package whose check script passes flags to spec check as a spec root", async () => {
    for (const check of [
      "node ../../vibestack/spec.ts check --fast",
      "node ../../vibestack/spec.ts check ",
      "node ../../vibestack/spec.ts check",
    ]) {
      const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-pr-gate-roots-"));
      try {
        execFileSync("git", ["-c", "init.defaultBranch=main", "init", "-q"], { cwd: scratch });
        execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: scratch });
        execFileSync("git", ["config", "user.name", "Test"], { cwd: scratch });
        fs.writeFileSync(path.join(scratch, "package.json"), JSON.stringify({ name: "root" }));
        fs.writeFileSync(path.join(scratch, "pnpm-workspace.yaml"), "packages:\n  - 'packages/*'\n");
        fs.mkdirSync(path.join(scratch, "packages", "a"), { recursive: true });
        fs.writeFileSync(
          path.join(scratch, "packages", "a", "package.json"),
          JSON.stringify({ name: "a", scripts: { check } }),
        );
        execFileSync("git", ["add", "-A"], { cwd: scratch });
        execFileSync("git", ["commit", "-q", "-m", "init"], { cwd: scratch });
        const rec = createRecorder();
        const code = await runCli({
          argv: ["pr-gate", "--base", "HEAD", "--json"],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: rec.io,
        });
        expect(code).toBe(0);
        const parsed = JSON.parse(rec.out()) as { readonly data?: { readonly roots?: readonly string[] } };
        expect(parsed.data?.roots).toEqual([".", "packages/a"]);
      } finally {
        fs.rmSync(scratch, { recursive: true, force: true });
      }
    }
  });
});
