import { describe, expect, test } from "vitest";
import { defineCommand, runCli, type CliIo } from "../src/index.ts";

const rootDir = process.cwd();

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

const echo = defineCommand({
  name: "echo",
  summary: "Echo input",
  flags: {
    prefix: { kind: "string", description: "Prefix text" },
  },
  run: ({ flags, positionals }) => {
    const joined = positionals.join(" ");
    const text = flags.prefix ? `${flags.prefix}:${joined}` : joined;
    return { ok: true, data: { text }, lines: [text] };
  },
});

async function run(argv: readonly string[]) {
  const recorded = createRecorder();
  const code = await runCli({ argv, commands: [echo], rootDir, cwd: rootDir, io: recorded.io });
  return { code, out: recorded.out(), err: recorded.err() };
}

describe("global boolean flag values", () => {
  test("reads --json=true before and after the command as JSON output", async () => {
    for (const argv of [["--json=true", "echo", "hello"], ["echo", "hello", "--json=true"]]) {
      const result = await run(argv);
      expect(result.code).toBe(0);
      expect(JSON.parse(result.out)).toEqual({ ok: true, command: "echo", data: { text: "hello" } });
    }
  });

  test("reads --json=false before and after the command as text output", async () => {
    for (const argv of [["--json=false", "echo", "hello"], ["echo", "hello", "--json=false"]]) {
      const result = await run(argv);
      expect(result.code).toBe(0);
      expect(result.out).toBe("hello\n");
    }
  });

  test("the last global boolean value wins", async () => {
    const off = await run(["--json", "--json=false", "echo", "hello"]);
    expect(off.code).toBe(0);
    expect(off.out).toBe("hello\n");

    const on = await run(["--json=false", "--json=true", "echo", "hello"]);
    expect(on.code).toBe(0);
    expect(JSON.parse(on.out)).toEqual({ ok: true, command: "echo", data: { text: "hello" } });
  });

  test("reads --help=true and --help=false before the command", async () => {
    const shown = await run(["--help=true", "echo"]);
    expect(shown.code).toBe(0);
    expect(shown.out).toContain("Usage: pnpm cli echo");

    const hidden = await run(["--help=false", "echo", "hello"]);
    expect(hidden.code).toBe(0);
    expect(hidden.out).toBe("hello\n");
  });

  test("reads --json=true after the help command", async () => {
    const result = await run(["help", "--json=true"]);
    expect(result.code).toBe(0);
    const payload = JSON.parse(result.out) as { readonly ok: boolean; readonly command: string };
    expect(payload.ok).toBe(true);
    expect(payload.command).toBe("help");
  });

  test("a --json=true string-flag value stays a value", async () => {
    const result = await run(["echo", "--prefix=--json=true", "hello"]);
    expect(result.code).toBe(0);
    expect(result.out).toBe("--json=true:hello\n");
  });
});
