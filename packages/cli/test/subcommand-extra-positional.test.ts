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

describe("subcommand extra positional validation", () => {
  test("usd-invoice and review-fund refuse a second positional instead of discarding it", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-extra-positional-"));
    try {
      for (const [argv, command, extra] of [
        [["usd-invoice", "issue", "123", "--json"], "usd-invoice", "123"],
        [["usd-invoice", "list", "my-project", "--json"], "usd-invoice", "my-project"],
        [["review-fund", "report", "2026-11", "--json"], "review-fund", "2026-11"],
        [["review-fund", "list", "extra", "--json"], "review-fund", "extra"],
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
          command,
          error: `Unexpected positional argument "${extra}".`,
        });
      }

      const statusRec = createRecorder();
      expect(
        await runCli({
          argv: ["status", "apps/app", "--json"],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: statusRec.io,
        }),
      ).toBe(2);
      expect(JSON.parse(statusRec.out()) as unknown).toEqual({
        ok: false,
        command: "status",
        error: 'Unexpected positional argument "apps/app". Pass --package <name|path> instead.',
      });

      const control = createRecorder();
      expect(
        await runCli({
          argv: ["review-fund", "list", "--json"],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: control.io,
        }),
      ).toBe(2);
      expect(JSON.parse(control.out()) as unknown).toEqual({
        ok: false,
        command: "review-fund",
        error: "Pass --project <id>.",
      });
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
