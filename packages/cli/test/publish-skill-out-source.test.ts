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

describe("publish-skill --out inside the skills source tree", () => {
  test("package refuses an --out that would break its own source invariant, and writes nothing", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-publish-out-source-"));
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

      for (const out of [path.join(scratch, "skills"), path.join(scratch, "skills", "slop-contributor")]) {
        const recorder = createRecorder();
        expect(
          await runCli({
            argv: ["publish-skill", "package", "--skill", "slop-contributor", "--out", out, "--json"],
            commands,
            rootDir: scratch,
            cwd: scratch,
            io: recorder.io,
          }),
        ).not.toBe(0);
        expect(recorder.out()).toContain("--out");
        expect(fs.existsSync(path.join(scratch, "skills", "slop-contributor", "PROVENANCE.json"))).toBe(false);
        expect(fs.existsSync(path.join(scratch, "skills", "index.json"))).toBe(false);
        expect(fs.existsSync(path.join(scratch, "skills", "slop-contributor", "index.json"))).toBe(false);
      }

      const validate = createRecorder();
      expect(
        await runCli({
          argv: ["publish-skill", "validate", "--skill", "slop-contributor", "--json"],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: validate.io,
        }),
      ).toBe(0);

      const control = createRecorder();
      expect(
        await runCli({
          argv: ["publish-skill", "package", "--skill", "slop-contributor", "--out", path.join(scratch, "out"), "--json"],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: control.io,
        }),
      ).toBe(0);
      expect(fs.existsSync(path.join(scratch, "out", "index.json"))).toBe(true);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
