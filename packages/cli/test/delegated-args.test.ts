import { describe, expect, test } from "vitest";
import { buildDelegatedArgs } from "../src/commands/delegate.ts";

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

  test("trims a padded delegated subcommand but leaves later positionals untouched", () => {
    expect(buildDelegatedArgs({ positionals: [" status ", "/abs/target dir "], json: false })).toEqual([
      "status",
      "--",
      "/abs/target dir ",
    ]);
    expect(buildDelegatedArgs({ positionals: ["\tstart\n", "svc"], json: true })).toEqual([
      "start",
      "--json",
      "--",
      "svc",
    ]);
  });
});
