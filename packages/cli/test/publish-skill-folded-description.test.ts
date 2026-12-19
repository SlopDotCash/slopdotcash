import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

describe("publish-skill folded description", () => {
  test("reads a plain description folded onto the next line", async () => {
    const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-publish-folded-"));
    try {
      execFileSync("git", ["-c", "init.defaultBranch=main", "init", "-q"], { cwd: rootDir });
      execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: rootDir });
      execFileSync("git", ["config", "user.name", "Test"], { cwd: rootDir });
      fs.mkdirSync(path.join(rootDir, "skills", "slop-contributor"), { recursive: true });
      fs.writeFileSync(
        path.join(rootDir, "skills", "slop-contributor", "SKILL.md"),
        "---\nname: slop-contributor\ndescription: Valid contributor skill\n  for agents that publish skills\nmetadata:\n  author: slopdotcash\n  version: \"1.0.0\"\n---\n\n# Slop\n",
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
      expect(parsed.data?.skills?.[0]?.description).toBe("Valid contributor skill for agents that publish skills");
      expect(parsed.data?.skills?.[0]?.author).toBe("slopdotcash");
    } finally {
      fs.rmSync(rootDir, { recursive: true, force: true });
    }
  });
});
