import { describe, expect, it } from "vitest";
import { runDelegatedTool } from "../src/commands/delegate.ts";

const ctx = {
  rootDir: "/repo",
  cwd: "/repo",
  json: true,
  io: { writeOut: () => undefined, writeErr: () => undefined },
};

describe("runDelegatedTool", () => {
  it("names the failure when the delegated tool reports a blank JSON error", async () => {
    for (const error of ["", "   "]) {
      const result = await runDelegatedTool("qa", ["check"], ["check"], ctx, async (_argv, _rootDir, io) => {
        io.stdout(JSON.stringify({ ok: false, error }));
        return 3;
      });
      expect(result).toMatchObject({ ok: false, message: "qa check exited with code 3", exitCode: 3 });
    }
  });

  it("keeps a non-blank JSON error as the message", async () => {
    const result = await runDelegatedTool("qa", ["check"], ["check"], ctx, async (_argv, _rootDir, io) => {
      io.stdout(JSON.stringify({ ok: false, error: "no such story" }));
      return 2;
    });
    expect(result).toMatchObject({ ok: false, message: "no such story", exitCode: 2 });
  });
});
