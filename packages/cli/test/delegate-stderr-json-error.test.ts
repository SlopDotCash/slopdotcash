import { describe, expect, test } from "vitest";
import { runDelegatedTool } from "../src/commands/delegate.ts";
import type { CliContext } from "../src/runner.ts";

function makeCtx(): CliContext {
  return {
    rootDir: "/tmp",
    cwd: "/tmp",
    json: true,
    io: { writeOut: () => undefined, writeErr: () => undefined },
  };
}

describe("delegated tool failures", () => {
  test("reports the error field of a JSON failure written to stderr", async () => {
    const result = await runDelegatedTool("qa", ["check"], [], makeCtx(), async (_args, _root, io) => {
      io.stderr('{"error":"boom happened"}\n');
      return 1;
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toBe("boom happened");
      expect(result.exitCode).toBe(1);
    }
  });

  test("keeps a plain-text stderr failure as the message", async () => {
    const result = await runDelegatedTool("qa", ["check"], [], makeCtx(), async (_args, _root, io) => {
      io.stderr("plain failure\n");
      return 2;
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toBe("plain failure");
  });
});
