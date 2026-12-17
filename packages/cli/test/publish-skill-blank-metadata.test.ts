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

async function validateWithMetadata(metadataLines: readonly string[]): Promise<{ readonly author: unknown; readonly version: unknown }> {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-publish-blank-metadata-"));
  try {
    execFileSync("git", ["-c", "init.defaultBranch=main", "init", "-q"], { cwd: scratch });
    execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: scratch });
    execFileSync("git", ["config", "user.name", "Test"], { cwd: scratch });
    fs.mkdirSync(path.join(scratch, "skills", "slop-contributor"), { recursive: true });
    fs.writeFileSync(
      path.join(scratch, "skills", "slop-contributor", "SKILL.md"),
      ["---", "name: slop-contributor", "description: Helps contributors.", "metadata:", ...metadataLines, "---", "", "# Slop", ""].join("\n"),
    );
    execFileSync("git", ["add", "-A"], { cwd: scratch });
    execFileSync("git", ["commit", "-q", "-m", "init"], { cwd: scratch });
    const rec = createRecorder();
    expect(
      await runCli({
        argv: ["publish-skill", "validate", "--skill", "slop-contributor", "--json"],
        commands,
        rootDir: scratch,
        cwd: scratch,
        io: rec.io,
      }),
    ).toBe(0);
    const payload = JSON.parse(rec.out()) as {
      readonly data: { readonly skills: readonly [{ readonly author: unknown; readonly version: unknown }] };
    };
    return payload.data.skills[0];
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}

describe("publish-skill blank metadata", () => {
  test("reads a blank author and version as absent instead of empty strings", async () => {
    const skill = await validateWithMetadata(["  author:", '  version: "   "']);
    expect(skill.author).toBeNull();
    expect(skill.version).toBeNull();
  });

  test("still reads a named author and version", async () => {
    const skill = await validateWithMetadata(["  author: Ada", "  version: 1.2.3"]);
    expect(skill.author).toBe("Ada");
    expect(skill.version).toBe("1.2.3");
  });
});
