import { describe, expect, test } from "vitest";
import { defineCommand, runCli } from "../src/runner.ts";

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

function recorder() {
  let out = "";
  let err = "";
  return {
    io: {
      writeOut: (text: string) => {
        out += text;
      },
      writeErr: (text: string) => {
        err += text;
      },
    },
    out: () => out,
    err: () => err,
  };
}

const run = (argv: readonly string[], io: ReturnType<typeof recorder>["io"]) =>
  runCli({ argv, commands: [echo], rootDir: "/repo", cwd: "/repo", io });

describe("combined short clusters ending in a string flag", () => {
  test("a following --json/--help is the flag's ambiguous value, not a global flag", async () => {
    for (const global of ["--json", "--help"]) {
      const recorded = recorder();
      expect(await run(["echo", "-up", global, "hello"], recorded.io)).toBe(2);
      expect(recorded.out()).toBe("");
      expect(recorded.err()).toContain("ambiguous");
    }
  });

  test("combined, attached, and plain spellings still parse as before", async () => {
    const combined = recorder();
    expect(await run(["echo", "-up", "ok", "hello", "--json"], combined.io)).toBe(0);
    expect(JSON.parse(combined.out()).data).toEqual({ text: "ok:HELLO" });

    const attached = recorder();
    expect(await run(["echo", "-upok", "hello"], attached.io)).toBe(0);
    expect(attached.out()).toBe("ok:HELLO\n");

    const stringFirst = recorder();
    expect(await run(["echo", "-pu", "hello", "--json"], stringFirst.io)).toBe(0);
    expect(JSON.parse(stringFirst.out()).data).toEqual({ text: "u:hello" });
  });

  test("non-letter shorts in a combined cluster also expect the string value", async () => {
    const digitBoolean = defineCommand({
      name: "echo",
      summary: "Echo input",
      flags: {
        one: { kind: "boolean", short: "1", description: "Digit boolean" },
        prefix: { kind: "string", short: "p", description: "Prefix text" },
      },
      run: ({ flags, positionals }) => {
        const text = `${flags.prefix ?? ""}:${positionals.join(" ")}`;
        return { ok: true, data: { text }, lines: [text] };
      },
    });
    const digitString = defineCommand({
      name: "echo",
      summary: "Echo input",
      flags: {
        upper: { kind: "boolean", short: "u", description: "Uppercase output" },
        prefix: { kind: "string", short: "1", description: "Prefix text" },
      },
      run: ({ flags, positionals }) => {
        const text = `${flags.prefix ?? ""}:${positionals.join(" ")}`;
        return { ok: true, data: { text }, lines: [text] };
      },
    });
    for (const [command, cluster] of [
      [digitBoolean, "-1p"],
      [digitString, "-u1"],
    ] as const) {
      const ambiguous = recorder();
      expect(
        await runCli({
          argv: ["echo", cluster, "--json", "hello"],
          commands: [command],
          rootDir: "/repo",
          cwd: "/repo",
          io: ambiguous.io,
        }),
      ).toBe(2);
      expect(ambiguous.err()).toContain("ambiguous");

      const combined = recorder();
      expect(
        await runCli({
          argv: ["echo", cluster, "ok", "hello", "--json"],
          commands: [command],
          rootDir: "/repo",
          cwd: "/repo",
          io: combined.io,
        }),
      ).toBe(0);
      expect(JSON.parse(combined.out()).data).toEqual({ text: "ok:hello" });
    }
  });
});
