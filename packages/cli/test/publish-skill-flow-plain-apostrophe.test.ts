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

describe("publish-skill flow metadata plain apostrophe", () => {
  test("validates flow metadata whose plain author scalar contains an apostrophe", async () => {
    const cases = [
      { metadata: "{author: kim's bot, version: \"1.0\"}", author: "kim's bot", version: "1.0" },
      { metadata: "{author: 'kim''s bot', version: \"1.0\",}", author: "kim's bot", version: "1.0" },
      { metadata: "{\"author\": \"kim: the author\", 'version': '1:0'}", author: "kim: the author", version: "1:0" },
    ] as const;
    for (const { metadata, author, version } of cases) {
      const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-publish-flow-apostrophe-"));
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
        expect(
          await runCli({ argv: ["publish-skill", "validate", "--skill", "slop", "--json"], commands, rootDir: scratch, cwd: scratch, io: rec.io }),
        ).toBe(0);
        const parsed = JSON.parse(rec.out()) as {
          readonly data: { readonly skills: readonly { readonly author: string | null; readonly version: string | null }[] };
        };
        expect(parsed.data.skills[0]?.author).toBe(author);
        expect(parsed.data.skills[0]?.version).toBe(version);
      } finally {
        fs.rmSync(scratch, { recursive: true, force: true });
      }
    }
  });
});
