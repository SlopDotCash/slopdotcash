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

describe("publish-skill block-scalar description", () => {
  test("refuses a block-scalar description it cannot read", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-publish-block-scalar-"));
    try {
      execFileSync("git", ["-c", "init.defaultBranch=main", "init", "-q"], { cwd: scratch });
      execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: scratch });
      execFileSync("git", ["config", "user.name", "Test"], { cwd: scratch });
      const skillDir = path.join(scratch, "skills", "slop-contributor");
      fs.mkdirSync(skillDir, { recursive: true });
      const skillFile = path.join(skillDir, "SKILL.md");
      const write = (description: string) =>
        fs.writeFileSync(skillFile, `---\nname: slop-contributor\ndescription: ${description}\n---\n\n# Slop\n`);
      write('"Valid contributor skill"');
      execFileSync("git", ["add", "-A"], { cwd: scratch });
      execFileSync("git", ["commit", "-q", "-m", "init"], { cwd: scratch });

      const validate = async () => {
        const rec = createRecorder();
        const code = await runCli({
          argv: ["publish-skill", "validate", "--skill", "slop-contributor", "--json"],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: rec.io,
        });
        return { code, out: rec.out() };
      };

      for (const header of ["|", ">-", "|+2"]) {
        write(header);
        const refused = await validate();
        expect(refused.code).toBe(1);
        expect(refused.out).toContain('Invalid frontmatter value for');
      }

      write('"|"');
      const quoted = await validate();
      expect(quoted.code).toBe(0);
      expect(quoted.out).toContain('"description": "|"');
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
