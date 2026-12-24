import { describe, expect, test } from "vitest";
import { buildDelegatedArgs } from "../src/commands/delegate.ts";

describe("buildDelegatedArgs first positional", () => {
  test("keeps a dash-leading first positional from becoming a flag", () => {
    expect(buildDelegatedArgs({ positionals: ["--all"], json: false })).toEqual(["--", "--all"]);
    expect(buildDelegatedArgs({ positionals: ["--json"], json: false })).toEqual(["--", "--json"]);
  });

  test("ordinary subcommands are still delegated bare", () => {
    expect(buildDelegatedArgs({ positionals: ["status"], json: true })).toEqual(["status", "--json"]);
    expect(buildDelegatedArgs({ positionals: [], json: false })).toEqual([]);
  });
});
