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
    const text = `${flags.prefix ?? "-"}:${positionals.join(" ")}`;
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

describe("CLI global flags after a short-flag cluster", () => {
  test("a cluster ending in a string flag does not let --json or --help be extracted as global", async () => {
    for (const global of ["--json", "--help"]) {
      const rec = recorder();
      expect(
        await runCli({ argv: ["echo", "-up", global, "hello"], commands: [echo], rootDir: "/tmp", cwd: "/tmp", io: rec.io }),
      ).toBe(2);
      expect(rec.out()).toBe("");
      expect(rec.err()).toContain("ambiguous");
    }
  });

  test("the same cluster still takes a separate or attached value", async () => {
    for (const argv of [["echo", "-up", "ok", "hello"], ["echo", "-upok", "hello"]]) {
      const rec = recorder();
      expect(await runCli({ argv, commands: [echo], rootDir: "/tmp", cwd: "/tmp", io: rec.io })).toBe(0);
      expect(rec.out()).toBe("ok:hello\n");
    }
  });
});
