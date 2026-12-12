import { describe, expect, test } from "vitest";
import { runDelegatedTool } from "../src/commands/delegate.ts";
import type { CliContext } from "../src/runner.ts";

const ctx: CliContext = {
  rootDir: "/repo",
  cwd: "/repo",
  json: true,
  io: { writeOut: () => undefined, writeErr: () => undefined },
};

describe("runDelegatedTool JSON output", () => {
  test("keeps a delegated JSON null as the data, not the raw-output fallback", async () => {
    const result = await runDelegatedTool("qa", ["plan"], [], ctx, async (_argv, _rootDir, io) => {
      io.stdout("null\n");
      return 0;
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.data).toBeNull();
  });

  test("still falls back to raw output when the tool prints no JSON", async () => {
    const result = await runDelegatedTool("qa", ["plan"], [], ctx, async (_argv, _rootDir, io) => {
      io.stdout("plain text\n");
      return 0;
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.data).toEqual({ exitCode: 0, output: "plain text" });
  });
});
