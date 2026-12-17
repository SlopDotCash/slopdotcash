import { describe, expect, test } from "vitest";
import { runDelegatedTool } from "../src/commands/delegate.ts";
import type { CliContext } from "../src/runner.ts";

function context(json: boolean): CliContext {
  return {
    rootDir: "/repo",
    cwd: "/repo",
    json,
    io: { writeOut: () => undefined, writeErr: () => undefined },
  };
}

describe("runDelegatedTool CRLF output", () => {
  test("lines and output carry no carriage return from CRLF line endings", async () => {
    const invoke = async (
      _argv: readonly string[],
      _rootDir: string,
      io: { readonly stdout: (chunk: string) => void; readonly stderr: (chunk: string) => void },
    ): Promise<number> => {
      io.stdout("first\r\nsecond\r\n");
      return 0;
    };
    await expect(runDelegatedTool("qa", ["plan"], ["plan"], context(false), invoke)).resolves.toEqual({
      ok: true,
      data: { exitCode: 0, output: "first\nsecond" },
      lines: ["first", "second"],
    });
  });

  test("ordinary LF output is unchanged", async () => {
    const invoke = async (
      _argv: readonly string[],
      _rootDir: string,
      io: { readonly stdout: (chunk: string) => void; readonly stderr: (chunk: string) => void },
    ): Promise<number> => {
      io.stdout("first\nsecond\n");
      return 0;
    };
    await expect(runDelegatedTool("qa", ["plan"], ["plan"], context(false), invoke)).resolves.toEqual({
      ok: true,
      data: { exitCode: 0, output: "first\nsecond" },
      lines: ["first", "second"],
    });
  });
});
