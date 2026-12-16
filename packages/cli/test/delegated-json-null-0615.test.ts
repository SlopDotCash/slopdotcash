import { describe, expect, test } from "vitest";
import { runDelegatedTool } from "../src/commands/delegate.ts";
import type { CliContext } from "../src/runner.ts";

const context: CliContext = {
  rootDir: "/tmp",
  cwd: "/tmp",
  json: true,
  io: { writeOut: () => undefined, writeErr: () => undefined },
};

const answering = (output: string) => async (
  _argv: readonly string[],
  _rootDir: string,
  io: { readonly stdout: (chunk: string) => void; readonly stderr: (chunk: string) => void },
): Promise<number> => {
  io.stdout(output);
  return 0;
};

describe("runDelegatedTool JSON answers", () => {
  test("a delegated tool answering JSON null returns null as its data", async () => {
    const result = await runDelegatedTool("qa", ["status"], [], context, answering("null\n"));
    expect(result).toEqual({ ok: true, data: null, lines: ["null"] });
  });

  test("other JSON values and plain output keep their existing shapes", async () => {
    await expect(runDelegatedTool("qa", ["status"], [], context, answering("false\n")))
      .resolves.toEqual({ ok: true, data: false, lines: ["false"] });
    await expect(runDelegatedTool("qa", ["status"], [], context, answering("ready\n")))
      .resolves.toEqual({ ok: true, data: { exitCode: 0, output: "ready" }, lines: ["ready"] });
  });
});
