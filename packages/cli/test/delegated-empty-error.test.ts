import { describe, expect, test } from "vitest";
import type { CliContext } from "../src/runner.ts";
import { runDelegatedTool } from "../src/commands/delegate.ts";

const ctx: CliContext = {
  rootDir: "/repo",
  cwd: "/repo",
  json: true,
  io: { writeOut: () => undefined, writeErr: () => undefined },
};

function invoke(out: string, err: string) {
  return async (
    _argv: readonly string[],
    _rootDir: string,
    io: { readonly stdout: (chunk: string) => void; readonly stderr: (chunk: string) => void },
  ): Promise<number> => {
    io.stdout(out);
    io.stderr(err);
    return 1;
  };
}

describe("runDelegatedTool blank JSON error", () => {
  for (const out of ['{"error":""}', '{"error":"   "}', '{"error":"\\n\\t"}']) {
    test(`falls back to stderr instead of a blank message for ${out}`, async () => {
      const result = await runDelegatedTool("qa", ["run"], [], ctx, invoke(out, "delegated boom\n"));
      expect(result).toMatchObject({ ok: false, message: "delegated boom", exitCode: 1 });
    });
  }

  test("falls back to the exit-code message when stderr is also blank", async () => {
    const result = await runDelegatedTool("qa", ["run"], [], ctx, invoke('{"error":""}', ""));
    expect(result).toMatchObject({ ok: false, message: "qa run exited with code 1", exitCode: 1 });
  });

  test("keeps a real JSON error message", async () => {
    const result = await runDelegatedTool("qa", ["run"], [], ctx, invoke('{"error":"real failure"}', "ignored\n"));
    expect(result).toMatchObject({ ok: false, message: "real failure", exitCode: 1 });
  });
});
