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

describe("publish-skill padded flag values", () => {
  test("trims padded --skill, --out and --token-env values instead of refusing or misplacing them", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-publish-padded-"));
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

      const validate = createRecorder();
      expect(await runCli({ argv: ["publish-skill", "validate", "--skill", " slop-contributor ", "--json"], commands, rootDir: scratch, cwd: scratch, io: validate.io })).toBe(0);

      const pack = createRecorder();
      expect(await runCli({ argv: ["publish-skill", "package", "--skill", "slop-contributor", "--out", " packaged ", "--json"], commands, rootDir: scratch, cwd: scratch, io: pack.io })).toBe(0);
      expect(fs.existsSync(path.join(scratch, "packaged", "index.json"))).toBe(true);
      expect(fs.existsSync(path.join(scratch, " packaged "))).toBe(false);

      const blankOut = createRecorder();
      expect(await runCli({ argv: ["publish-skill", "package", "--skill", "slop-contributor", "--out", "   ", "--json"], commands, rootDir: scratch, cwd: scratch, io: blankOut.io })).toBe(2);
      expect(fs.existsSync(path.join(scratch, "index.json"))).toBe(false);

      const publish = createRecorder();
      expect(await runCli({ argv: ["publish-skill", "publish", "--dry-run", "--registry", " clawhub ", "--token-env", " SLOP_TEST_PADDED_TOKEN ", "--json"], commands, rootDir: scratch, cwd: scratch, io: publish.io })).toBe(0);
      expect(JSON.parse(publish.out()) as unknown).toMatchObject({ ok: true, data: { tokenEnv: "SLOP_TEST_PADDED_TOKEN" } });
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
