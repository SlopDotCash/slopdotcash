import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

describe("publish-skill folded comment", () => {
  test("drops a trailing comment on a folded description line", async () => {
    const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-publish-folded-"));
    try {
      execFileSync("git", ["-c", "init.defaultBranch=main", "init", "-q"], { cwd: rootDir });
      execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: rootDir });
      execFileSync("git", ["config", "user.name", "Test"], { cwd: rootDir });
      fs.mkdirSync(path.join(rootDir, "skills", "slop-contributor"), { recursive: true });
      fs.writeFileSync(
        path.join(rootDir, "skills", "slop-contributor", "SKILL.md"),
        "---\nname: slop-contributor\ndescription: Valid contributor skill\n  for agents # internal note\nmetadata:\n  author: slopdotcash\n  version: \"1.0.0\"\n---\n\n# Slop\n",
      );
      execFileSync("git", ["add", "-A"], { cwd: rootDir });
      execFileSync("git", ["commit", "-q", "-m", "init"], { cwd: rootDir });
      const stdout: string[] = [];
      const io: CliIo = { writeOut: (text) => stdout.push(text), writeErr: () => undefined };
      const code = await runCli({
        argv: ["publish-skill", "validate", "--skill", "slop-contributor", "--json"],
        commands,
        rootDir,
        cwd: rootDir,
        io,
      });
      expect(code).toBe(0);
      const parsed = JSON.parse(stdout.join("")) as {
        readonly data?: { readonly skills?: readonly { readonly description?: string; readonly author?: string | null }[] };
      };
      expect(parsed.data?.skills?.[0]?.description).toBe("Valid contributor skill for agents");
      expect(parsed.data?.skills?.[0]?.author).toBe("slopdotcash");
    } finally {
      fs.rmSync(rootDir, { recursive: true, force: true });
    }
  });
});

describe("publish-skill folded shapes", () => {
  async function validate(frontmatter: string) {
    const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-publish-folded-"));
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

  test("refuses a mapping-shaped folded line and folds a blank line to a newline", async () => {
    const mapping = await validate('name: slop-contributor\ndescription: Valid contributor skill\n  version: "1.0"\nmetadata:\n  author: slopdotcash');
    expect(mapping.code).toBe(1);
    const blank = await validate("name: slop-contributor\ndescription: Valid contributor skill\n\n  for agents # internal note\nmetadata:\n  author: slopdotcash");
    expect(blank.code).toBe(0);
    const parsed = JSON.parse(blank.out) as { readonly data?: { readonly skills?: readonly { readonly description?: string }[] } };
    expect(parsed.data?.skills?.[0]?.description).toBe("Valid contributor skill\nfor agents");
  });
});
