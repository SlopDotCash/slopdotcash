import { describe, expect, test } from "vitest";
import { defineCommand, type CliContext } from "../src/runner.ts";

const ctx: CliContext = {
  rootDir: "/repo",
  cwd: "/repo",
  json: false,
  io: { writeOut: () => undefined, writeErr: () => undefined },
};

const probe = defineCommand({
  name: "probe",
  summary: "Probe flag parsing",
  flags: {
    month: { kind: "string", short: "m", description: "Month" },
    header: { kind: "string", multiple: true, description: "Header" },
    changed: { kind: "boolean", description: "Changed" },
  },
  run: ({ flags, positionals }) => ({ ok: true, data: { month: flags.month, header: flags.header, positionals } }),
});

describe("repeated single-value flags", () => {
  test("refuses a repeated --month instead of silently keeping the last value", async () => {
    for (const argv of [
      ["--month", "2026-01", "--month", "2026-02"],
      ["--month=2026-01", "-m", "2026-02"],
      ["-m2026-01", "--month=2026-02"],
    ] as const) {
      expect(await probe.execute([...argv], ctx)).toEqual({
        ok: false,
        message: "--month must be given only once.",
        exitCode: 2,
      });
    }
  });

  test("still accepts one value, repeated multiple flags, and flag-like positionals after --", async () => {
    expect(await probe.execute(["--month", "2026-01", "--header", "a: 1", "--header", "b: 2"], ctx)).toEqual({
      ok: true,
      data: { month: "2026-01", header: ["a: 1", "b: 2"], positionals: [] },
    });
    expect(await probe.execute(["--month=--month", "--", "--month", "2026-02"], ctx)).toEqual({
      ok: true,
      data: { month: "--month", header: [], positionals: ["--month", "2026-02"] },
    });
  });
});
