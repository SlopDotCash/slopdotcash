import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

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

function createFixture(): string {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-qa-ineffective-"));
  fs.writeFileSync(path.join(scratch, "package.json"), JSON.stringify({ name: "probe-root" }));
  fs.mkdirSync(path.join(scratch, "spec"), { recursive: true });
  fs.writeFileSync(path.join(scratch, "spec", "index.md"), "# Fixture\n\n## Story: Manual check\n\nChecked manually.\n");
  return scratch;
}

describe("qa flags that do not take effect for the subcommand", () => {
  test("refuses each ineffective flag instead of ignoring it", async () => {
    const scratch = createFixture();
    try {
      for (const [argv, error] of [
        [["qa", "clean", "--status", "fail", "--json"], "--status does not take effect for qa clean."],
        [
          ["qa", "clean", "--status", "fail", "--note", "hi", "--json"],
          "--status, --note do not take effect for qa clean.",
        ],
        [["qa", "status", "--no-cache", "--json"], "--no-cache does not take effect for qa status."],
        [["qa", "plan", "--note", "hi", "--json"], "--note does not take effect for qa plan."],
        [["qa", "run", "--evidence", "bundle", "--json"], "--evidence does not take effect for qa run."],
        [
          ["qa", "record", "--story", "Manual check", "--status", "pass", "--summary", "--json"],
          "--summary does not take effect for qa record.",
        ],
      ] as const) {
        const rec = createRecorder();
        expect(await runCli({ argv: [...argv], commands, rootDir: scratch, cwd: scratch, io: rec.io })).toBe(1);
        expect(JSON.parse(rec.out()) as unknown).toEqual({
          ok: false,
          command: "qa",
          error,
          data: { ok: false, error },
        });
      }

      const human = createRecorder();
      expect(
        await runCli({ argv: ["qa", "clean", "--status", "fail"], commands, rootDir: scratch, cwd: scratch, io: human.io }),
      ).toBe(1);
      expect(human.err()).toBe("error: --status does not take effect for qa clean.\n");
      expect(human.out()).toBe("");
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

  test("still accepts flags that take effect for the subcommand", async () => {
    const scratch = createFixture();
    try {
      const status = createRecorder();
      expect(
        await runCli({ argv: ["qa", "status", "--summary", "--json"], commands, rootDir: scratch, cwd: scratch, io: status.io }),
      ).toBe(0);

      const clean = createRecorder();
      expect(await runCli({ argv: ["qa", "clean", "--json"], commands, rootDir: scratch, cwd: scratch, io: clean.io })).toBe(0);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
