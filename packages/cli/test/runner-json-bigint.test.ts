import { describe, expect, test } from "vitest";
import { defineCommand, runCli } from "../src/runner.ts";

describe("runCli --json", () => {
  test("a command result holding a bigint still prints as JSON", async () => {
    const command = defineCommand({
      name: "count",
      summary: "Count",
      run: () => ({ ok: true, data: { total: 9007199254740993n } }),
    });
    let out = "";
    const code = await runCli({
      argv: ["--json", "count"],
      commands: [command],
      rootDir: ".",
      cwd: ".",
      io: { writeOut: (text) => { out += text; }, writeErr: (text) => { out += text; } },
    });
    expect(code).toBe(0);
    expect(JSON.parse(out)).toEqual({ ok: true, command: "count", data: { total: "9007199254740993" } });
  });
});
