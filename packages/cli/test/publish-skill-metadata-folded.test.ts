import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

describe("publish-skill metadata folded", () => {
  async function validate(frontmatter: string) {
    const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-publish-meta-folded-"));
    try {
      execFileSync("git", ["-c", "init.defaultBranch=main", "init", "-q"], { cwd: rootDir });
      execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: rootDir });
      execFileSync("git", ["config", "user.name", "Test"], { cwd: rootDir });
      fs.mkdirSync(path.join(rootDir, "skills", "slop-contributor"), { recursive: true });
      fs.writeFileSync(path.join(rootDir, "skills", "slop-contributor", "SKILL.md"), `---\n${frontmatter}\n---\n\n# Slop\n`);
      execFileSync("git", ["add", "-A"], { cwd: rootDir });
      execFileSync("git", ["commit", "-q", "-m", "init"], { cwd: rootDir });
      const stdout: string[] = [];
      const io: CliIo = { writeOut: (text) => stdout.push(text), writeErr: () => undefined };
      const code = await runCli({ argv: ["publish-skill", "validate", "--skill", "slop-contributor", "--json"], commands, rootDir, cwd: rootDir, io });
      return { code, out: stdout.join("") };
    } finally {
      fs.rmSync(rootDir, { recursive: true, force: true });
    }
  }

  test("folds a plain metadata value with YAML blank-line and mapping rules", async () => {
    const folded = await validate('name: slop-contributor\ndescription: Valid contributor skill for agents\nmetadata:\n  author: Ada\n    Lovelace # internal note\n  version: "1.0.0"');
    expect(folded.code).toBe(0);
    const parsed = JSON.parse(folded.out) as { readonly data?: { readonly skills?: readonly { readonly author?: string | null }[] } };
    expect(parsed.data?.skills?.[0]?.author).toBe("Ada Lovelace");
    const mapping = await validate('name: slop-contributor\ndescription: Valid contributor skill for agents\nmetadata:\n  author: Ada\n    version: "1.0.0"');
    expect(mapping.code).toBe(1);
    const twoBlanks = await validate('name: slop-contributor\ndescription: Valid contributor skill for agents\nmetadata:\n  author: Example\n\n\n    Team\n  version: "1.0.0"');
    expect(twoBlanks.code).toBe(0);
    expect((JSON.parse(twoBlanks.out) as { data?: { skills?: readonly { author?: string | null }[] } }).data?.skills?.[0]?.author).toBe("Example\n\nTeam");
    const trailing = await validate('name: slop-contributor\ndescription: Valid contributor skill for agents\nmetadata:\n  author: Example  \n    Team\n  version: "1.0.0"');
    expect(trailing.code).toBe(0);
    expect((JSON.parse(trailing.out) as { data?: { skills?: readonly { author?: string | null }[] } }).data?.skills?.[0]?.author).toBe("Example Team");
    const bareKey = await validate('name: slop-contributor\ndescription: Valid contributor skill for agents\nmetadata:\n  author: Ada\n    version:\n  version: "1.0.0"');
    expect(bareKey.code).toBe(1);
    const nested = await validate('name: slop-contributor\ndescription: Valid contributor skill for agents\nmetadata:\n  author:\n    version: "9.9.9"');
    expect(nested.code).toBe(1);
  });
});
