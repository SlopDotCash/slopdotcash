import { describe, expect, test } from "vitest";
import { defineCommand, runCli, type CliIo } from "../src/runner.ts";

const echo = defineCommand({
  name: "echo",
  summary: "Echo input",
  flags: {
    upper: { kind: "boolean", short: "u", description: "Uppercase output" },
    prefix: { kind: "string", short: "p", description: "Prefix text" },
  },
  run: ({ flags, positionals }) => {
    const joined = positionals.join(" ");
    const body = flags.upper ? joined.toUpperCase() : joined;
    const text = flags.prefix ? `${flags.prefix}:${body}` : body;
    return { ok: true, data: { text }, lines: [text] };
  },
});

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

async function run(argv: readonly string[]): Promise<{ readonly code: number; readonly out: string; readonly err: string }> {
  const recorded = recorder();
  const code = await runCli({ argv, commands: [echo], rootDir: "/tmp", cwd: "/tmp", io: recorded.io });
  return { code, out: recorded.out(), err: recorded.err() };
}

describe("runCli grouped short flags", () => {
  test("a grouped string flag followed by --json is ambiguous, like the long form", async () => {
    const grouped = await run(["echo", "-up", "--json", "hello"]);
    expect(grouped.code).toBe(2);
    expect(grouped.out).toBe("");
    expect(grouped.err).toContain("ambiguous");
  });

  test("a grouped string flag followed by --help is ambiguous, like the long form", async () => {
    const grouped = await run(["echo", "-up", "--help", "hello"]);
    expect(grouped.code).toBe(2);
    expect(grouped.out).toBe("");
    expect(grouped.err).toContain("ambiguous");
  });

  test("a grouped string flag still takes the next argument as its value", async () => {
    const grouped = await run(["echo", "-up", "ok", "hello"]);
    expect(grouped.code).toBe(0);
    expect(grouped.out).toBe("ok:HELLO\n");
  });

  test("a grouped string flag still takes an attached value and a later --json", async () => {
    const grouped = await run(["echo", "-upok", "hello", "--json"]);
    expect(grouped.code).toBe(0);
    expect(JSON.parse(grouped.out)).toEqual({ ok: true, command: "echo", data: { text: "ok:HELLO" } });
  });
});
