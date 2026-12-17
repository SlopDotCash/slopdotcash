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

describe("qa inapplicable flags", () => {
  test("refuses flags that do not apply to the subcommand instead of silently ignoring them", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-qa-inapplicable-flags-"));
    try {
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "qa-fixture", private: true, type: "module" }));
      fs.mkdirSync(path.join(root, "spec"), { recursive: true });
      fs.writeFileSync(path.join(root, "spec", "index.md"), "# Fixture\n\n## Story: Manual check\n\nChecked manually.\n");
      const sentinel = path.join(root, ".cache", "qa", "receipts.json");
      fs.mkdirSync(path.dirname(sentinel), { recursive: true });
      fs.writeFileSync(sentinel, "{}");

      for (const [argv, error] of [
        [["qa", "clean", "--story", "Manual check", "--json"], "--story does not apply to qa clean."],
        [["qa", "plan", "--status", "pass", "--json"], "--status does not apply to qa plan."],
        [["qa", "record", "--changed", "--story", "Manual check", "--status", "pass", "--json"], "--changed does not apply to qa record."],
        [["qa", "status", "--story", "Manual check", "--json"], "--story does not apply to qa status."],
      ] as const) {
        const rec = createRecorder();
        expect(await runCli({ argv: [...argv], commands, rootDir: root, cwd: root, io: rec.io })).toBe(2);
        expect(JSON.parse(rec.out()) as unknown).toEqual({ ok: false, command: "qa", error });
      }
      expect(fs.existsSync(sentinel)).toBe(true);

      const plan = createRecorder();
      expect(
        await runCli({ argv: ["qa", "plan", "--story", "Manual check", "--summary", "--json"], commands, rootDir: root, cwd: root, io: plan.io }),
      ).toBe(0);

      const clean = createRecorder();
      expect(await runCli({ argv: ["qa", "clean", "--json"], commands, rootDir: root, cwd: root, io: clean.io })).toBe(0);
      expect(fs.existsSync(sentinel)).toBe(false);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
