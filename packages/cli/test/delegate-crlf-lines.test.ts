import { describe, expect, test } from "vitest";
import { runDelegatedTool } from "../src/commands/delegate.ts";
import type { CliContext } from "../src/runner.ts";

const ctx: CliContext = {
  rootDir: "/tmp",
  cwd: "/tmp",
  json: false,
  io: { writeOut: () => undefined, writeErr: () => undefined },
};

describe("delegated tool CRLF output", () => {
  test("splits CRLF output into lines without carriage returns", async () => {
    const crlf = await runDelegatedTool("tool", ["sub"], [], ctx, async (_argv, _root, io) => {
      io.stdout("alpha\r\nbeta\r\n");
      return 0;
    });
    expect(crlf).toEqual({
      ok: true,
      data: { exitCode: 0, output: "alpha\r\nbeta" },
      lines: ["alpha", "beta"],
    });

    const mixed = await runDelegatedTool("tool", ["sub"], [], ctx, async (_argv, _root, io) => {
      io.stdout("alpha\nbeta\r\n");
      return 0;
    });
    expect(mixed.ok && mixed.lines).toEqual(["alpha", "beta"]);

    const lf = await runDelegatedTool("tool", ["sub"], [], ctx, async (_argv, _root, io) => {
      io.stdout("alpha\nbeta\n");
      return 0;
    });
    expect(lf).toEqual({
      ok: true,
      data: { exitCode: 0, output: "alpha\nbeta" },
      lines: ["alpha", "beta"],
    });
  });
});
