import { describe, expect, test } from "vitest";
import { runDelegatedTool } from "../src/commands/delegate.ts";
import type { CliContext } from "../src/runner.ts";

const ctx: CliContext = {
  rootDir: "/tmp",
  cwd: "/tmp",
  json: true,
  io: { writeOut: () => undefined, writeErr: () => undefined },
};

describe("delegated nested error message", () => {
  test("reports the message inside a nested JSON error object", async () => {
    const result = await runDelegatedTool("qa", ["check"], [], ctx, async (_argv, _root, io) => {
      io.stdout('{"error":{"message":"boom nested"}}\n');
      return 1;
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toBe("boom nested");
  });

  test("still reports a plain string JSON error as before", async () => {
    const result = await runDelegatedTool("qa", ["check"], [], ctx, async (_argv, _root, io) => {
      io.stdout('{"error":"boom plain"}\n');
      return 1;
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toBe("boom plain");
  });
});
