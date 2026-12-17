import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { publishSkillCommand } from "../src/commands/publishSkill.ts";
import { runCli, type CliIo } from "../src/runner.ts";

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

function createSkillFixture(): string {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-publish-inapplicable-"));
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
  return scratch;
}

async function run(scratch: string, argv: readonly string[]) {
  const rec = createRecorder();
  const code = await runCli({ argv, commands: [publishSkillCommand], rootDir: scratch, cwd: scratch, io: rec.io });
  return { code, out: rec.out(), err: rec.err() };
}

describe("publish-skill flags that do not apply to the action", () => {
  test("refuses publish-only and package flags on validate, and publish-only flags on package", async () => {
    const scratch = createSkillFixture();
    try {
      const outDir = path.join(scratch, "out");
      for (const [argv, error] of [
        [["publish-skill", "validate", "--registry", "clawhub", "--json"], "--registry only takes effect with publish."],
        [["publish-skill", "validate", "--token-env", "SOME_TOKEN", "--json"], "--token-env only takes effect with publish."],
        [["publish-skill", "validate", "--out", outDir, "--json"], "--out only takes effect with package or publish."],
        [["publish-skill", "validate", "--dry-run", "--json"], "--dry-run only takes effect with package or publish."],
        [["publish-skill", "validate", "--allow-working-tree", "--json"], "--allow-working-tree only takes effect with publish."],
        [["publish-skill", "package", "--out", outDir, "--registry", "clawhub", "--json"], "--registry only takes effect with publish."],
        [["publish-skill", "package", "--out", outDir, "--allow-working-tree", "--json"], "--allow-working-tree only takes effect with publish."],
      ] as const) {
        const result = await run(scratch, [...argv]);
        expect(result.code).toBe(2);
        expect(JSON.parse(result.out) as unknown).toEqual({ ok: false, command: "publish-skill", error });
      }
      expect(fs.existsSync(outDir)).toBe(false);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

  test("still validates plainly and packages with --out and --dry-run", async () => {
    const scratch = createSkillFixture();
    try {
      const validated = await run(scratch, ["publish-skill", "validate", "--skill", "slop-contributor", "--json"]);
      expect(validated.code).toBe(0);
      expect(validated.out).toContain('"action": "validate"');

      const packaged = await run(scratch, [
        "publish-skill",
        "package",
        "--skill",
        "slop-contributor",
        "--out",
        path.join(scratch, "out"),
        "--dry-run",
        "--json",
      ]);
      expect(packaged.code).toBe(0);
      expect(packaged.out).toContain('"action": "package"');
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
