import { describe, expect, test } from "vitest";
import { buildDelegatedArgs, runDelegatedTool } from "../src/commands/delegate.ts";
import type { CliContext } from "../src/runner.ts";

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

describe("runDelegatedTool failure message", () => {
  const ctx: CliContext = {
    rootDir: "/repo",
    cwd: "/repo",
    json: true,
    io: { writeOut: () => undefined, writeErr: () => undefined },
  };

  test("an empty delegated error string does not hide the failure", async () => {
    const result = await runDelegatedTool("qa", ["plan"], [], ctx, (_argv, _rootDir, io) => {
      io.stdout(JSON.stringify({ error: "" }));
      return Promise.resolve(1);
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toBe("qa plan exited with code 1");
  });

  test("a real delegated error string still wins", async () => {
    const result = await runDelegatedTool("qa", ["plan"], [], ctx, (_argv, _rootDir, io) => {
      io.stdout(JSON.stringify({ error: "story missing" }));
      return Promise.resolve(1);
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toBe("story missing");
  });
});
