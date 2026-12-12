import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

function createRecorder(): { readonly io: CliIo; readonly out: () => string } {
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
  };
}

describe("emulate and qa empty string flag validation", () => {
  for (const [argv, command, error] of [
    [["emulate", "capture", "--manifest", "", "--json"], "emulate", "--manifest must not be empty."],
    [["emulate", "capture", "--service=", "--json"], "emulate", "--service must not be empty."],
    [["emulate", "capture", "--url", "  ", "--json"], "emulate", "--url must not be empty."],
    [["emulate", "capture", "--method", "\t", "--json"], "emulate", "--method must not be empty."],
    [["emulate", "capture", "--body", " ", "--json"], "emulate", "--body must not be empty."],
    [["emulate", "capture", "--out", "  ", "--json"], "emulate", "--out must not be empty."],
    [["emulate", "capture", "--capture", "  ", "--json"], "emulate", "--capture must not be empty."],
    [["emulate", "capture", "--emulator-url", "  ", "--json"], "emulate", "--emulator-url must not be empty."],
    [["emulate", "audit", "--path", "  ", "--json"], "emulate", "--path must not be empty."],
    [["emulate", "capture", "--header", "", "--json"], "emulate", "--header must not be empty."],
    [["emulate", "capture", "--header", "  ", "--json"], "emulate", "--header must not be empty."],
    [["emulate", "verify", "--ignore-key=", "--json"], "emulate", "--ignore-key must not be empty."],
    [["emulate", "verify", "--ignore-key", " ", "--json"], "emulate", "--ignore-key must not be empty."],
    [["qa", "plan", "--base", "  ", "--json"], "qa", "--base must not be empty."],
    [["qa", "plan", "--story", "  ", "--json"], "qa", "--story must not be empty."],
    [["qa", "record", "--status", "  ", "--json"], "qa", "--status must not be empty."],
    [["qa", "record", "--evidence", "  ", "--json"], "qa", "--evidence must not be empty."],
    [["qa", "record", "--note", "  ", "--json"], "qa", "--note must not be empty."],
    [["qa", "status", "--branch", "  ", "--json"], "qa", "--branch must not be empty."],
  ] as const) {
    test(`"${argv.join(" ")}" refuses with exit code 2 before any delegation`, async () => {
      const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-delegated-flags-"));
      try {
        fs.writeFileSync(path.join(scratch, "package.json"), JSON.stringify({ name: "probe-root" }));
        const rec = createRecorder();
        expect(await runCli({ argv: [...argv], commands, rootDir: scratch, cwd: scratch, io: rec.io })).toBe(2);
        expect(JSON.parse(rec.out()) as unknown).toEqual({ ok: false, command, error });
      } finally {
        fs.rmSync(scratch, { recursive: true, force: true });
      }
    });
  }
});
