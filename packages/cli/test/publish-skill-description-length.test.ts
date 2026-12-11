import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

function createRecorder(): { readonly io: CliIo; readonly out: () => string; readonly err: () => string } {
  const stdout: string[] = [];
  const stderr: string[] = [];
  return {
    io: {
      writeOut: (text) => {
        stdout.push(text);
      },
      writeErr: (text) => {
        stderr.push(text);
      },
    },
    out: () => stdout.join(""),
    err: () => stderr.join(""),
  };
}

async function validateDescription(description: string): Promise<{ readonly exitCode: number; readonly out: string }> {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-publish-description-"));
  try {
    execFileSync("git", ["-c", "init.defaultBranch=main", "init", "-q"], { cwd: scratch });
    execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: scratch });
    execFileSync("git", ["config", "user.name", "Test"], { cwd: scratch });
    fs.mkdirSync(path.join(scratch, "skills", "slop-contributor"), { recursive: true });
    fs.writeFileSync(
      path.join(scratch, "skills", "slop-contributor", "SKILL.md"),
      `---\nname: slop-contributor\ndescription: ${JSON.stringify(description)}\n---\n\n# Slop\n`,
    );
    execFileSync("git", ["add", "-A"], { cwd: scratch });
    execFileSync("git", ["commit", "-q", "-m", "init"], { cwd: scratch });
    const recorder = createRecorder();
    const exitCode = await runCli({
      argv: ["publish-skill", "validate", "--skill", "slop-contributor", "--json"],
      commands,
      rootDir: scratch,
      cwd: scratch,
      io: recorder.io,
    });
    return { exitCode, out: `${recorder.out()}${recorder.err()}` };
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}

describe("publish-skill description length", () => {
  test("counts description characters, not UTF-16 units", async () => {
    const atLimit = await validateDescription(`${"a".repeat(1023)}\u{1F600}`);
    expect(atLimit.exitCode).toBe(0);

    const overLimit = await validateDescription(`${"a".repeat(1024)}\u{1F600}`);
    expect(overLimit.exitCode).toBe(1);
    expect(overLimit.out).toContain("1025 characters; max 1024");
  });
});
