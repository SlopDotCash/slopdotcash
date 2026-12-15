import { describe, expect, it } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

const root = process.cwd();

function recorder(): { readonly io: CliIo; readonly out: () => string; readonly err: () => string } {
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

describe("cli help", () => {
  it("refuses an extra argument after the command name instead of ignoring it", async () => {
    const human = recorder();
    expect(await runCli({ argv: ["help", "status", "bogus"], commands, rootDir: root, cwd: root, io: human.io })).toBe(2);
    expect(human.out()).toBe("");
    expect(human.err()).toContain('Unexpected argument "bogus"');

    const structured = recorder();
    expect(await runCli({ argv: ["help", "status", "bogus", "--json"], commands, rootDir: root, cwd: root, io: structured.io })).toBe(2);
    expect(JSON.parse(structured.out())).toMatchObject({ ok: false, command: "help" });
  });

  it("still shows help for one command name", async () => {
    const human = recorder();
    expect(await runCli({ argv: ["help", "status"], commands, rootDir: root, cwd: root, io: human.io })).toBe(0);
    expect(human.out()).toContain("Usage: pnpm cli status");
  });
});
