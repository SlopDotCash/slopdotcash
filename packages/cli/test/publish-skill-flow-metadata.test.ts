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

describe("publish-skill flow metadata", () => {
  test("validates a skill whose metadata is a YAML flow mapping", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-publish-flow-metadata-"));
    try {
      execFileSync("git", ["-c", "init.defaultBranch=main", "init", "-q"], { cwd: scratch });
      execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: scratch });
      execFileSync("git", ["config", "user.name", "Test"], { cwd: scratch });
      fs.mkdirSync(path.join(scratch, "skills", "slop"), { recursive: true });
      fs.writeFileSync(
        path.join(scratch, "skills", "slop", "SKILL.md"),
        '---\nname: slop\ndescription: alpha beta\nmetadata: {author: kim, version: "1.0"}\n---\nbody\n',
      );
      execFileSync("git", ["add", "-A"], { cwd: scratch });
      execFileSync("git", ["commit", "-q", "-m", "init"], { cwd: scratch });
      const rec = createRecorder();
      expect(
        await runCli({ argv: ["publish-skill", "validate", "--skill", "slop", "--json"], commands, rootDir: scratch, cwd: scratch, io: rec.io }),
      ).toBe(0);
      const parsed = JSON.parse(rec.out()) as {
        readonly data: { readonly skills: readonly { readonly author: string | null; readonly version: string | null }[] };
      };
      expect(parsed.data.skills[0]?.author).toBe("kim");
      expect(parsed.data.skills[0]?.version).toBe("1.0");
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
