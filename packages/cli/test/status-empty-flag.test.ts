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

describe("status empty --package validation", () => {
  test("rejects empty and whitespace-only --package values with exit code 2", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-status-flag-"));
    try {
      fs.writeFileSync(path.join(scratch, "package.json"), JSON.stringify({ name: "probe-root" }));
      fs.mkdirSync(path.join(scratch, "apps", "app"), { recursive: true });
      fs.writeFileSync(path.join(scratch, "apps", "app", "package.json"), JSON.stringify({ name: "@repo/app" }));

      for (const argv of [
        ["status", "--package", "", "--json"],
        ["status", "--package=", "--json"],
        ["status", "--package", "   ", "--json"],
        ["status", "-p", "", "--json"],
      ] as const) {
        const rec = createRecorder();
        expect(
          await runCli({
            argv: [...argv],
            commands,
            rootDir: scratch,
            cwd: scratch,
            io: rec.io,
          }),
        ).toBe(2);
        expect(JSON.parse(rec.out()) as unknown).toEqual({
          ok: false,
          command: "status",
          error: "--package must not be empty.",
        });
      }
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
