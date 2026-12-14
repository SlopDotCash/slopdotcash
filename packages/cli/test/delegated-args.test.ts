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

describe("runDelegatedTool JSON null", () => {
  const ctx = { json: true, rootDir: "/tmp", io: { writeOut: () => undefined, writeErr: () => undefined } } as unknown as Parameters<typeof runDelegatedTool>[3];
  const invokePrinting = (text: string) => async (_argv: readonly string[], _rootDir: string, io: { stdout: (chunk: string) => void }) => {
    io.stdout(text);
    return 0;
  };

  test("preserves a JSON null success result as data", async () => {
    const result = await runDelegatedTool("tool", ["status"], [], ctx, invokePrinting("null\n"));
    expect(result.ok).toBe(true);
    expect(result.data).toBeNull();
  });

  test("still wraps non-JSON success output", async () => {
    const result = await runDelegatedTool("tool", ["status"], [], ctx, invokePrinting("not json\n"));
    expect(result.data).toEqual({ exitCode: 0, output: "not json" });
  });
});
