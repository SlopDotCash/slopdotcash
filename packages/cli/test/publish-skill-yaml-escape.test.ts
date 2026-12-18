import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

function makeSkillRepo(skillContent: string): string {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-publish-yaml-escape-"));
  execFileSync("git", ["-c", "init.defaultBranch=main", "init", "-q"], { cwd: scratch });
  execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: scratch });
  execFileSync("git", ["config", "user.name", "Test"], { cwd: scratch });
  fs.mkdirSync(path.join(scratch, "skills", "slop"), { recursive: true });
  fs.writeFileSync(path.join(scratch, "skills", "slop", "SKILL.md"), skillContent);
  execFileSync("git", ["add", "-A"], { cwd: scratch });
  execFileSync("git", ["commit", "-q", "-m", "init"], { cwd: scratch });
  return scratch;
}

async function validate(content: string): Promise<{ readonly code: number; readonly payload: unknown }> {
  const scratch = makeSkillRepo(content);
  try {
    const out: string[] = [];
    const io: CliIo = { writeOut: (text) => out.push(text), writeErr: () => undefined };
    const code = await runCli({
      argv: ["publish-skill", "validate", "--skill", "slop", "--json"],
      commands,
      rootDir: scratch,
      cwd: scratch,
      io,
    });
    return { code, payload: JSON.parse(out.join("")) as unknown };
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}

describe("publish-skill YAML double-quoted escapes", () => {
  test("validates a description using YAML hex and underscore escapes", async () => {
    const result = await validate('---\nname: slop\ndescription: "Use \\x41gent \\_skills"\n---\nbody\n');
    expect(result.code).toBe(0);
    const payload = result.payload as {
      readonly data: { readonly skills: readonly { readonly description: string }[] };
    };
    expect(payload.data.skills[0]?.description).toBe("Use Agent \u00A0skills");
  });

  test("still refuses a double-quoted description with an unknown escape", async () => {
    const result = await validate('---\nname: slop\ndescription: "Use \\qgent skills"\n---\nbody\n');
    expect(result.code).toBe(1);
  });
});
