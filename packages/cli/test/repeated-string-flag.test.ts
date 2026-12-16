import { describe, expect, test } from "vitest";
import { defineCommand, runCli, type CliIo } from "../src/runner.ts";

function createRecorder(): { readonly io: CliIo; readonly out: () => string; readonly err: () => string } {
  const stdout: string[] = [];
  const stderr: string[] = [];
  return {
    io: {
      writeOut: (text) => {
        stdout.push(text);
      },
      writeErr: (text) => {
        stderr.push(text);
      },
    },
    out: () => stdout.join(""),
    err: () => stderr.join(""),
  };
}

const probe = defineCommand({
  name: "probe",
  summary: "Probe repeated flag handling",
  flags: {
    stage: { kind: "string", short: "s", description: "Target stage" },
    header: { kind: "string", multiple: true, description: "Repeatable header" },
  },
  run: ({ flags }) => ({
    ok: true,
    data: { stage: flags.stage, header: flags.header },
    lines: [`stage=${flags.stage ?? ""} headers=${String(flags.header.length)}`],
  }),
});

async function run(argv: readonly string[]) {
  const rec = createRecorder();
  const code = await runCli({ argv, commands: [probe], rootDir: "/tmp", cwd: "/tmp", io: rec.io });
  return { code, out: rec.out(), err: rec.err() };
}

describe("repeated string flags", () => {
  test("refuses a single-value flag given twice instead of silently keeping the last value", async () => {
    for (const argv of [
      ["probe", "--stage", "staging", "--stage", "production"],
      ["probe", "-s", "staging", "--stage=production"],
      ["probe", "--stage=staging", "-sproduction"],
    ] as const) {
      const result = await run([...argv]);
      expect(result.code).toBe(2);
      expect(result.err).toContain("--stage must be given only once.");
      expect(result.out).toBe("");
    }
  });

  test("still accepts a flag declared multiple, and a flag-like value after --", async () => {
    const repeated = await run(["probe", "--stage", "staging", "--header", "a: 1", "--header", "b: 2"]);
    expect(repeated.code).toBe(0);
    expect(repeated.out).toContain("stage=staging headers=2");

    const positional = await run(["probe", "--stage", "staging", "--", "--stage", "production"]);
    expect(positional.code).toBe(0);
    expect(positional.out).toContain("stage=staging headers=0");
  });
});
