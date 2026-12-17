import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { commands, defineCommand, runCli, type CliIo } from "../src/index.ts";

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

describe("boolean flags written with a value", () => {
  test("--json=true and --help=false are honoured before and after the command", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-boolean-flag-"));
    try {
      fs.writeFileSync(path.join(scratch, "package.json"), JSON.stringify({ name: "probe-root" }));
      const before = createRecorder();
      expect(await runCli({ argv: ["--json=true", "status"], commands, rootDir: scratch, cwd: scratch, io: before.io })).toBe(0);
      expect((JSON.parse(before.out()) as { readonly ok: boolean }).ok).toBe(true);

      const after = createRecorder();
      expect(
        await runCli({ argv: ["status", "--json=false", "--help=false"], commands, rootDir: scratch, cwd: scratch, io: after.io }),
      ).toBe(0);
      expect(after.out()).toContain("specs:");
      expect(after.out()).not.toContain('"ok"');
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

  test("a command boolean flag written --flag=false stays off and --flag=true turns on", async () => {
    const echo = defineCommand({
      name: "echo",
      summary: "Echo input",
      flags: {
        upper: { kind: "boolean", description: "Uppercase output" },
        prefix: { kind: "string", description: "Prefix text" },
      },
      run: ({ flags, positionals }) => {
        const joined = positionals.join(" ");
        const text = flags.upper ? joined.toUpperCase() : joined;
        return { ok: true, data: { text }, lines: [text] };
      },
    });

    const off = createRecorder();
    expect(await runCli({ argv: ["echo", "--upper=false", "hello"], commands: [echo], rootDir: ".", cwd: ".", io: off.io })).toBe(0);
    expect(off.out()).toBe("hello\n");

    const on = createRecorder();
    expect(await runCli({ argv: ["echo", "--upper=true", "hello"], commands: [echo], rootDir: ".", cwd: ".", io: on.io })).toBe(0);
    expect(on.out()).toBe("HELLO\n");

    const literal = createRecorder();
    expect(await runCli({ argv: ["echo", "--prefix=--upper=true", "hello"], commands: [echo], rootDir: ".", cwd: ".", io: literal.io })).toBe(0);
    expect(literal.out()).toBe("hello\n");
  });

  test("a boolean flag value that is neither true nor false is refused", async () => {
    const global = createRecorder();
    expect(await runCli({ argv: ["--json=yes", "status"], commands, rootDir: ".", cwd: ".", io: global.io })).toBe(2);
    expect(global.err()).toContain("--json");
    expect(global.err()).toContain("true or false");

    const echo = defineCommand({
      name: "echo",
      summary: "Echo input",
      flags: {
        upper: { kind: "boolean", description: "Uppercase output" },
      },
      run: () => ({ ok: true, data: {}, lines: ["ran"] }),
    });
    const local = createRecorder();
    expect(await runCli({ argv: ["echo", "--upper=yes", "hello"], commands: [echo], rootDir: ".", cwd: ".", io: local.io })).toBe(2);
    expect(local.err()).toContain("--upper");
    expect(local.err()).toContain("true or false");
    expect(local.out()).toBe("");
  });
});
