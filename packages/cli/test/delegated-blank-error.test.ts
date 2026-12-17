import { describe, expect, test } from "vitest";
import { runDelegatedTool } from "../src/commands/delegate.ts";
import type { CliContext } from "../src/index.ts";

const ctx: CliContext = {
  rootDir: "/tmp",
  cwd: "/tmp",
  json: true,
  io: { writeOut: () => undefined, writeErr: () => undefined },
};

describe("delegated tool failure message", () => {
  test("a blank delegated error falls back to stderr, then to the exit code", async () => {
    const withStderr = await runDelegatedTool("qa", ["plan"], [], ctx, async (_args, _rootDir, io) => {
      io.stdout('{"error":""}');
      io.stderr("real failure\n");
      return 3;
    });
    expect(withStderr.ok).toBe(false);
    if (!withStderr.ok) expect(withStderr.message).toBe("real failure");

    const blankOnly = await runDelegatedTool("qa", ["plan"], [], ctx, async (_args, _rootDir, io) => {
      io.stdout('{"error":"   "}');
      return 3;
    });
    expect(blankOnly.ok).toBe(false);
    if (!blankOnly.ok) expect(blankOnly.message).toBe("qa plan exited with code 3");

    const named = await runDelegatedTool("qa", ["plan"], [], ctx, async (_args, _rootDir, io) => {
      io.stdout('{"error":" boom "}');
      io.stderr("ignored\n");
      return 3;
    });
    expect(named.ok).toBe(false);
    if (!named.ok) expect(named.message).toBe("boom");
  });
});
