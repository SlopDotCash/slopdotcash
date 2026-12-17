import { describe, expect, test } from "vitest";
import { runDelegatedTool } from "../src/commands/delegate.ts";

async function delegated(stdout: string) {
  return runDelegatedTool(
    "qa",
    ["noop"],
    ["noop"],
    {
      rootDir: "/tmp",
      cwd: "/tmp",
      json: false,
      io: { writeOut: () => undefined, writeErr: () => undefined },
    },
    (_argv, _rootDir, io) => {
      io.stdout(stdout);
      return Promise.resolve(0);
    },
  );
}

describe("delegated newline-only output", () => {
  test("a delegated tool that prints only a newline emits no blank line", async () => {
    expect(await delegated("\n")).toEqual({ ok: true, data: { exitCode: 0, output: "" } });
  });

  test("still carries ordinary delegated output as lines", async () => {
    expect(await delegated("hello\n")).toEqual({
      ok: true,
      data: { exitCode: 0, output: "hello" },
      lines: ["hello"],
    });
    expect(await delegated("")).toEqual({ ok: true, data: { exitCode: 0, output: "" } });
  });
});
