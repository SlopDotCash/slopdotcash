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

describe("help for the help command", () => {
  test('"help help" shows the command list the global help advertises', async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-help-help-"));
    try {
      const human = createRecorder();
      expect(await runCli({ argv: ["help", "help"], commands, rootDir: scratch, cwd: scratch, io: human.io })).toBe(0);
      expect(human.out()).toContain("Commands:");
      expect(human.out()).toContain("List commands or show help for one command");
      expect(human.err()).toBe("");

      const structured = createRecorder();
      expect(await runCli({ argv: ["help", "help", "--json"], commands, rootDir: scratch, cwd: scratch, io: structured.io })).toBe(0);
      const payload = JSON.parse(structured.out()) as { ok: boolean; command: string; data: { commands: { name: string }[] } };
      expect(payload.ok).toBe(true);
      expect(payload.command).toBe("help");
      expect(payload.data.commands.map((cmd) => cmd.name)).toContain("status");

      const named = createRecorder();
      expect(await runCli({ argv: ["help", "status"], commands, rootDir: scratch, cwd: scratch, io: named.io })).toBe(0);
      expect(named.out()).toContain("Usage: pnpm cli status");
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
