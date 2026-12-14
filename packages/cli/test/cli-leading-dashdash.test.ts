import { describe, expect, test } from "vitest";
import { defineCommand, runCli, type CliIo } from "../src/index.ts";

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

const status = defineCommand({
  name: "status",
  summary: "Report status",
  run: () => ({ ok: true, data: { ready: true }, lines: ["ready"] }),
});

describe("CLI options terminator before the command", () => {
  test("dispatches the command named after a leading --", async () => {
    const recorder = createRecorder();
    const code = await runCli({
      argv: ["--json", "--", "status"],
      commands: [status],
      rootDir: process.cwd(),
      cwd: process.cwd(),
      io: recorder.io,
    });
    expect(code).toBe(0);
    expect(JSON.parse(recorder.out()) as unknown).toEqual({ ok: true, command: "status", data: { ready: true } });
  });

  test("a global flag after -- is a command name, not a global flag", async () => {
    const recorder = createRecorder();
    const code = await runCli({
      argv: ["--", "--json"],
      commands: [status],
      rootDir: process.cwd(),
      cwd: process.cwd(),
      io: recorder.io,
    });
    expect(code).toBe(2);
    expect(recorder.err()).toContain('Unknown command "--json"');
  });
});
