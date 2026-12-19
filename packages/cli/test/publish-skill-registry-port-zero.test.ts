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

describe("publish-skill registry port zero", () => {
  test("refuses a registry URL with port zero before planning publication", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-publish-registry-port-"));
    const previous = process.env.CLAWHUB_BASE_URL;
    try {
      execFileSync("git", ["-c", "init.defaultBranch=main", "init", "-q"], { cwd: scratch });
      execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: scratch });
      execFileSync("git", ["config", "user.name", "Test"], { cwd: scratch });
      fs.mkdirSync(path.join(scratch, "skills", "slop"), { recursive: true });
      fs.writeFileSync(
        path.join(scratch, "skills", "slop", "SKILL.md"),
        "---\nname: slop\ndescription: alpha beta\nmetadata:\n  author: kim\n---\nbody\n",
      );
      execFileSync("git", ["add", "-A"], { cwd: scratch });
      execFileSync("git", ["commit", "-q", "-m", "init"], { cwd: scratch });

      const custom = createRecorder();
      const customCode = await runCli({
        argv: ["publish-skill", "publish", "--skill", "slop", "--dry-run", "--registry", "https://registry.example.invalid:0/api", "--json"],
        commands,
        rootDir: scratch,
        cwd: scratch,
        io: custom.io,
      });
      expect(customCode).toBe(2);
      expect(custom.out()).toContain("port zero");

      process.env.CLAWHUB_BASE_URL = "https://registry.example.invalid:0000";
      const preset = createRecorder();
      const presetCode = await runCli({
        argv: ["publish-skill", "publish", "--skill", "slop", "--dry-run", "--registry", "clawhub", "--json"],
        commands,
        rootDir: scratch,
        cwd: scratch,
        io: preset.io,
      });
      expect(presetCode).toBe(2);
      expect(preset.out()).toContain("port zero");
      delete process.env.CLAWHUB_BASE_URL;

      const control = createRecorder();
      const controlCode = await runCli({
        argv: ["publish-skill", "publish", "--skill", "slop", "--dry-run", "--registry", "https://registry.example.invalid/api", "--json"],
        commands,
        rootDir: scratch,
        cwd: scratch,
        io: control.io,
      });
      expect(controlCode).toBe(0);
      expect(control.out()).toContain("https://registry.example.invalid/api");
    } finally {
      if (previous === undefined) delete process.env.CLAWHUB_BASE_URL;
      else process.env.CLAWHUB_BASE_URL = previous;
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
