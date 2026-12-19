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

describe("publish-skill metadata quoted keys", () => {
  test("reads author and version written under quoted metadata keys", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-publish-metadata-quoted-keys-"));
    try {
      fs.mkdirSync(path.join(scratch, "skills", "slop"), { recursive: true });
      fs.writeFileSync(
        path.join(scratch, "skills", "slop", "SKILL.md"),
        "---\nname: slop\ndescription: A skill.\nmetadata:\n  \"author\": kim\n  'version': \"1.0\"\n---\nBody\n",
      );
      execFileSync("git", ["init", "-q"], { cwd: scratch });
      execFileSync("git", ["-c", "user.email=a@b.c", "-c", "user.name=a", "commit", "-q", "--allow-empty", "-m", "x"], { cwd: scratch });
      const rec = createRecorder();
      const code = await runCli({
        argv: ["publish-skill", "validate", "--skill", "slop", "--json"],
        commands,
        rootDir: scratch,
        cwd: scratch,
        io: rec.io,
      });
      expect(code).toBe(0);
      const parsed = JSON.parse(rec.out()) as {
        readonly data?: { readonly skills?: readonly { readonly author?: string | null; readonly version?: string | null }[] };
      };
      expect(parsed.data?.skills?.[0]?.author).toBe("kim");
      expect(parsed.data?.skills?.[0]?.version).toBe("1.0");
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
