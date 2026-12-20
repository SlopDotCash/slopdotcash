import { describe, expect, it } from "vitest";
import { runDelegatedTool } from "../src/commands/delegate.ts";

const ctx = { rootDir: ".", cwd: ".", json: true, io: { writeOut: () => undefined, writeErr: () => undefined } };
const answering = (output: string) => async (_argv: readonly string[], _rootDir: string, io: { stdout: (chunk: string) => void }) => {
  io.stdout(output);
  return 0;
};

describe("delegated tool JSON answer", () => {
  it("reports a JSON null answer as null instead of an exit-code wrapper", async () => {
    const result = await runDelegatedTool("tool", ["run"], [], ctx, answering("null\n"));
    expect(result).toEqual({ ok: true, data: null, lines: ["null"] });
  });

  it("still wraps unparseable output and keeps other JSON answers", async () => {
    expect(await runDelegatedTool("tool", ["run"], [], ctx, answering("hello\n"))).toEqual({
      ok: true,
      data: { exitCode: 0, output: "hello" },
      lines: ["hello"],
    });
    expect(await runDelegatedTool("tool", ["run"], [], ctx, answering("false\n"))).toEqual({ ok: true, data: false, lines: ["false"] });
  });
});
