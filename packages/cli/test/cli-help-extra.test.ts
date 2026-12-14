import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

describe("help command", () => {
  test("help with a second positional is a usage error", async () => {
    let err = "";
    const io: CliIo = { writeOut: () => {}, writeErr: (text) => { err += text; } };
    expect(await runCli({ argv: ["help", "status", "extra"], commands, rootDir: process.cwd(), cwd: process.cwd(), io })).toBe(2);
    expect(err).toContain('Unexpected positional argument "extra"');
    expect(await runCli({ argv: ["help", "status"], commands, rootDir: process.cwd(), cwd: process.cwd(), io })).toBe(0);
  });
});
