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
      writeErr: () => {},
    },
    out: () => stdout.join(""),
  };
}

describe("publish-skill inapplicable action flags", () => {
  test("rejects flags that do not apply to validate/package instead of silently ignoring them", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-publish-inapplicable-"));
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

      const validateOut = path.join(scratch, "validate-out");
      const validateRec = createRecorder();
      expect(
        await runCli({
          argv: ["publish-skill", "validate", "--skill", "slop-contributor", "--out", validateOut, "--json"],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: validateRec.io,
        }),
      ).toBe(2);
      expect(JSON.parse(validateRec.out()) as unknown).toEqual({
        ok: false,
        command: "publish-skill",
        error: '--out does not apply to the "validate" action.',
      });
      expect(fs.existsSync(validateOut)).toBe(false);

      for (const [argv, flag] of [
        [
          ["publish-skill", "validate", "--registry", "bogus-registry", "--token-env", "lowercase", "--dry-run", "--allow-working-tree", "--json"],
          "--registry, --token-env, --dry-run, --allow-working-tree",
        ],
        [["publish-skill", "package", "--registry", "bogus-registry", "--dry-run", "--json"], "--registry"],
        [["publish-skill", "package", "--token-env", "lowercase", "--dry-run", "--json"], "--token-env"],
        [["publish-skill", "package", "--allow-working-tree", "--dry-run", "--json"], "--allow-working-tree"],
      ] as const) {
        const rec = createRecorder();
        expect(await runCli({ argv: [...argv], commands, rootDir: scratch, cwd: scratch, io: rec.io })).toBe(2);
        expect(rec.out()).toContain(flag);
        expect(rec.out()).toContain("not apply to the");
      }

      const packageOut = path.join(scratch, "package-out");
      const packageRec = createRecorder();
      expect(
        await runCli({
          argv: ["publish-skill", "package", "--out", packageOut, "--registry", "bogus-registry", "--json"],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: packageRec.io,
        }),
      ).toBe(2);
      expect(fs.existsSync(packageOut)).toBe(false);

      for (const argv of [
        ["publish-skill", "validate", "--skill", "slop-contributor", "--json"],
        ["publish-skill", "package", "--skill", "slop-contributor", "--dry-run", "--json"],
        ["publish-skill", "publish", "--skill", "slop-contributor", "--registry", "clawhub", "--dry-run", "--json"],
      ] as const) {
        const rec = createRecorder();
        expect(await runCli({ argv: [...argv], commands, rootDir: scratch, cwd: scratch, io: rec.io })).toBe(0);
      }

      const packaged = path.join(scratch, "packaged");
      const packagedRec = createRecorder();
      expect(
        await runCli({
          argv: ["publish-skill", "package", "--skill", "slop-contributor", "--out", packaged, "--json"],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: packagedRec.io,
        }),
      ).toBe(0);
      expect(fs.readdirSync(packaged).length).toBeGreaterThan(0);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
