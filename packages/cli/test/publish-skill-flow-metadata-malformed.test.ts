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

async function validate(metadata: string): Promise<{ readonly code: number; readonly author?: string | null; readonly version?: string | null }> {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-publish-flow-malformed-"));
  try {
    execFileSync("git", ["-c", "init.defaultBranch=main", "init", "-q"], { cwd: scratch });
    execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: scratch });
    execFileSync("git", ["config", "user.name", "Test"], { cwd: scratch });
    fs.mkdirSync(path.join(scratch, "skills", "slop"), { recursive: true });
    fs.writeFileSync(
      path.join(scratch, "skills", "slop", "SKILL.md"),
      `---\nname: slop\ndescription: alpha beta\nmetadata: ${metadata}\n---\nbody\n`,
    );
    execFileSync("git", ["add", "-A"], { cwd: scratch });
    execFileSync("git", ["commit", "-q", "-m", "init"], { cwd: scratch });
    const rec = createRecorder();
    const code = await runCli({ argv: ["publish-skill", "validate", "--skill", "slop", "--json"], commands, rootDir: scratch, cwd: scratch, io: rec.io });
    if (code !== 0) return { code };
    const parsed = JSON.parse(rec.out()) as {
      readonly data: { readonly skills: readonly { readonly author: string | null; readonly version: string | null }[] };
    };
    return { code, author: parsed.data.skills[0]?.author, version: parsed.data.skills[0]?.version };
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}

describe("publish-skill flow metadata malformed entries", () => {
  test("reads valid flow metadata and refuses malformed entries instead of guessing", async () => {
    const valid = [
      { metadata: "{author: kim's bot, version: \"1.0\"}", author: "kim's bot", version: "1.0" },
      { metadata: "{author: kim:the author, version: \"1.0\",}", author: "kim:the author", version: "1.0" },
      { metadata: "{author: 'kim''s bot', version: '1:0'}", author: "kim's bot", version: "1:0" },
    ] as const;
    for (const { metadata, author, version } of valid) {
      const result = await validate(metadata);
      expect(result.code).toBe(0);
      expect(result.author).toBe(author);
      expect(result.version).toBe(version);
    }
    for (const metadata of [
      "{author: kim, author: other, version: \"1.0\"}",
      "{author: kim,, version: \"1.0\"}",
      "{author: {name: kim}, version: \"1.0\"}",
      "{author: [kim], version: \"1.0\"}",
      "{author: 'kim, version: \"1.0\"}",
    ]) {
      expect((await validate(metadata)).code).not.toBe(0);
    }
  });
});
