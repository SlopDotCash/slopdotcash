import { describe, expect, test } from "vitest";
import { runDelegatedTool } from "../src/commands/delegate.ts";

const ctx = {
  rootDir: "/tmp",
  cwd: "/tmp",
  json: false,
  io: { writeOut: () => undefined, writeErr: () => undefined },
};

describe("runDelegatedTool", () => {
  test("reports a delegated tool that throws as a failed command with its message", async () => {
    const result = await runDelegatedTool("qa", ["status"], ["status"], ctx, async () => {
      throw new Error("spawn exploded");
    });
    expect(result).toEqual({ ok: false, message: "spawn exploded", exitCode: 1 });
  });

  test("still reports a delegated tool that exits normally", async () => {
    const result = await runDelegatedTool("qa", ["status"], ["status"], ctx, async (_argv, _rootDir, io) => {
      io.stdout("done\n");
      return 0;
    });
    expect(result).toEqual({ ok: true, data: { exitCode: 0, output: "done" }, lines: ["done"] });
  });
});
