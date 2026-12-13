import os from "node:os";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

describe("usd-invoice positive integer flags", () => {
  test("refuses an id past the safe integer range instead of rounding it to another invoice", async () => {
    const stdout: string[] = [];
    const io: CliIo = {
      writeOut: (text) => {
        stdout.push(text);
      },
      writeErr: () => undefined,
    };
    const code = await runCli({
      argv: ["usd-invoice", "inspect", "--cookie", "slop_session=test", "--id", "9007199254740993", "--json"],
      commands,
      rootDir: os.tmpdir(),
      cwd: os.tmpdir(),
      io,
    });
    expect(code).toBe(2);
    expect(stdout.join("")).toContain("--id must be a safe positive integer.");
  });
});
