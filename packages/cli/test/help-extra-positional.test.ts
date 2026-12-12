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

describe("cli help extra positional validation", () => {
  test('"help status extra" refuses with exit code 2 instead of discarding the extra argument', async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-help-"));
    try {
      const rec = createRecorder();
      expect(await runCli({ argv: ["help", "status", "extra"], commands, rootDir: scratch, cwd: scratch, io: rec.io })).toBe(2);
      expect(rec.out()).toBe("");
      expect(rec.err()).toContain('Unexpected positional argument "extra".');
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

  test('"--json help status extra" refuses with the structured help error', async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-help-"));
    try {
      const rec = createRecorder();
      expect(await runCli({ argv: ["--json", "help", "status", "extra"], commands, rootDir: scratch, cwd: scratch, io: rec.io })).toBe(2);
      expect(JSON.parse(rec.out()) as unknown).toEqual({
        ok: false,
        command: "help",
        error: 'Unexpected positional argument "extra". Run "pnpm cli help status" to show help for one command.',
      });
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

  test('"help status" still shows the command help', async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-help-"));
    try {
      const rec = createRecorder();
      expect(await runCli({ argv: ["help", "status"], commands, rootDir: scratch, cwd: scratch, io: rec.io })).toBe(0);
      expect(rec.out()).toContain("Usage: pnpm cli status");
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
