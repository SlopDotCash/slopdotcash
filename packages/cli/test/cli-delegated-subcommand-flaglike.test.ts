import { describe, expect, test } from "vitest";
import { buildDelegatedArgs } from "../src/commands/delegate.ts";
describe("buildDelegatedArgs subcommand", () => {
  test("a flag-like delegated subcommand stays a positional", () => {
    expect(buildDelegatedArgs({ positionals: ["--json"], json: false })).toEqual(["--", "--json"]);
    expect(buildDelegatedArgs({ positionals: ["start", "svc"], json: true })).toEqual(["start", "--json", "--", "svc"]);
  });
});
