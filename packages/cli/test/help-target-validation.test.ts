import { describe, expect, test } from "vitest";
import { defineCommand, runCli, type CliIo } from "../src/runner.ts";

const status = defineCommand({
  name: "status",
  summary: "Inspect workspace packages",
  run: () => ({ ok: true, data: {} }),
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
  const code = await runCli({ argv, commands: [status], rootDir: "/tmp", cwd: "/tmp", io: rec.io });
  return { code, out: rec.out(), err: rec.err() };
}

describe("help target validation", () => {
  test("help refuses a second target instead of discarding it", async () => {
    const extra = await run(["help", "status", "extra", "--json"]);
    expect(extra.code).toBe(2);
    expect(JSON.parse(extra.out) as unknown).toEqual({
      ok: false,
      command: "help",
      error: 'Unexpected positional argument "extra".',
    });

    const bogus = await run(["help", "status", "--bogus"]);
    expect(bogus.code).toBe(2);
    expect(bogus.err).toBe('error: Unexpected positional argument "--bogus".\n');
  });

  test("help help shows the command list it names", async () => {
    const human = await run(["help", "help"]);
    expect(human.code).toBe(0);
    expect(human.out).toContain("Commands:");
    expect(human.out).toContain("help");

    const structured = await run(["help", "help", "--json"]);
    expect(structured.code).toBe(0);
    const payload = JSON.parse(structured.out) as { ok: boolean; command: string; data: { commands: readonly { name: string }[] } };
    expect(payload.ok).toBe(true);
    expect(payload.command).toBe("help");
    expect(payload.data.commands.map((cmd) => cmd.name)).toEqual(["status"]);
  });

  test("help for one command still works", async () => {
    const single = await run(["help", "status"]);
    expect(single.code).toBe(0);
    expect(single.out).toContain("Usage: pnpm cli status [options]");

    const unknown = await run(["help", "nope"]);
    expect(unknown.code).toBe(2);
    expect(unknown.err).toContain('Unknown command "nope"');
  });
});
