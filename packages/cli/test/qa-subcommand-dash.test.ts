import { describe, expect, test } from "vitest";
import { runQa } from "../src/commands/qa.ts";

const flags = {
  changed: false,
  base: undefined,
  story: undefined,
  all: false,
  "no-cache": false,
  summary: false,
  status: undefined,
  evidence: undefined,
  note: undefined,
  branch: undefined,
} as const;

const ctx = {
  rootDir: "/tmp",
  cwd: "/tmp",
  json: true,
  io: { writeOut: () => undefined, writeErr: () => undefined },
};

describe("qa subcommand validation", () => {
  test("refuses a flag-like subcommand instead of forwarding it as a delegated flag", async () => {
    for (const subcommand of ["--json", "--changed", " -h"]) {
      await expect(runQa({ flags, positionals: [subcommand] }, ctx)).resolves.toEqual({
        ok: false,
        message: 'Subcommand must not start with "-".',
        exitCode: 2,
      });
    }
  });
});
