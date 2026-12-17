import { describe, expect, test } from "vitest";
import { defineCommand, runCli, type CliIo } from "../src/runner.ts";

const echoCommand = defineCommand({
  name: "echo",
  summary: "Echo positionals",
  flags: {
    package: { kind: "string", short: "p", description: "Package name" },
  },
  run: ({ flags, positionals }) => ({
    ok: true,
    data: { package: flags.package ?? null, positionals },
    lines: [`echo ${positionals.join(" ")}`],
  }),
});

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

async function run(argv: readonly string[]) {
  const rec = createRecorder();
  const code = await runCli({ argv, commands: [echoCommand], rootDir: "/tmp", cwd: "/tmp", io: rec.io });
  return { code, out: rec.out(), err: rec.err() };
}

describe("CLI leading -- separator", () => {
  test("runs the command named after a leading -- separator", async () => {
    const separated = await run(["--", "echo", "--package", "cli", "--json"]);
    expect(separated.code).toBe(0);
    expect(JSON.parse(separated.out) as unknown).toEqual({
      ok: true,
      command: "echo",
      data: { package: "cli", positionals: [] },
    });

    const globalFirst = await run(["--json", "--", "echo"]);
    expect(globalFirst.code).toBe(0);
    expect(JSON.parse(globalFirst.out) as unknown).toEqual({
      ok: true,
      command: "echo",
      data: { package: null, positionals: [] },
    });
  });

  test("still treats -- after the command as the positional separator", async () => {
    const plain = await run(["echo", "--package", "cli", "--json"]);
    expect(plain.code).toBe(0);
    expect(JSON.parse(plain.out) as unknown).toEqual({
      ok: true,
      command: "echo",
      data: { package: "cli", positionals: [] },
    });

    const positional = await run(["echo", "--", "--json"]);
    expect(positional.code).toBe(0);
    expect(positional.out).toBe("echo --json\n");

    const unknown = await run(["--", "bogus"]);
    expect(unknown.code).toBe(2);
    expect(unknown.err).toContain('Unknown command "--"');
  });
});
