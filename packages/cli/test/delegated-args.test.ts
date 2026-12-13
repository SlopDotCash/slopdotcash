import { describe, expect, test } from "vitest";
import { buildDelegatedArgs, runDelegatedTool } from "../src/commands/delegate.ts";

describe("buildDelegatedArgs", () => {
  test("keeps a dash-leading positional after the subcommand from becoming a flag", () => {
    expect(buildDelegatedArgs({ positionals: ["start", "--strict-verified"], json: false })).toEqual([
      "start",
      "--",
      "--strict-verified",
    ]);
  });

  test("keeps a flag-like string value from becoming a flag", () => {
    expect(
      buildDelegatedArgs({ positionals: ["plan"], strings: [["--story", "--json"]], json: false }),
    ).toEqual(["plan", "--story=--json"]);
    expect(
      buildDelegatedArgs({
        positionals: ["capture"],
        strings: [["--body", "--json"]],
        multiStrings: [["--header", ["X-Test: --json", "Y: z"]]],
        json: false,
      }),
    ).toEqual(["capture", "--body=--json", "--header=X-Test: --json", "--header=Y: z"]);
  });

  test("preserves ordinary delegation: subcommand, flags, then positionals", () => {
    expect(
      buildDelegatedArgs({
        positionals: ["status", "/abs/target"],
        booleans: [["--summary", true]],
        json: true,
      }),
    ).toEqual(["status", "--summary", "--json", "--", "/abs/target"]);
    expect(
      buildDelegatedArgs({ positionals: ["start", "svc"], strings: [["--timeout", "5000"]], json: true }),
    ).toEqual(["start", "--timeout=5000", "--json", "--", "svc"]);
  });
});

describe("runDelegatedTool output line endings", () => {
  test("reads CRLF output as lines without carriage returns", async () => {
    const ctx = { rootDir: "/tmp", cwd: "/tmp", json: false, io: { writeOut: () => undefined, writeErr: () => undefined } };
    const result = await runDelegatedTool("qa", ["status"], ["status"], ctx, (_argv, _rootDir, io) => {
      io.stdout("one\r\ntwo\r\n");
      return Promise.resolve(0);
    });
    expect(result).toEqual({ ok: true, data: { exitCode: 0, output: "one\ntwo" }, lines: ["one", "two"] });
    const plain = await runDelegatedTool("qa", ["status"], ["status"], ctx, (_argv, _rootDir, io) => {
      io.stdout("one\ntwo\n");
      return Promise.resolve(0);
    });
    expect(plain).toEqual(result);
  });

  test("reads CRLF stderr on a failing exit as lines without carriage returns", async () => {
    const written: string[] = [];
    const ctx = { rootDir: "/tmp", cwd: "/tmp", json: false, io: { writeOut: (text: string) => { written.push(text); }, writeErr: () => undefined } };
    const result = await runDelegatedTool("qa", ["status"], ["status"], ctx, (_argv, _rootDir, io) => {
      io.stdout("one\r\ntwo\r\n");
      io.stderr("bad\r\nworse\r\n");
      return Promise.resolve(3);
    });
    expect(result).toEqual({ ok: false, message: "bad\nworse", exitCode: 3 });
    expect(written).toEqual(["one\ntwo\n"]);
  });
});
