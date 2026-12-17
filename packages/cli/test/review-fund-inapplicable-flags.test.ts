// spec/settlement/reviewFund.md, "Story: Pay a flat fee for each qualifying review decision"; spec/settlement/reviewFund.md, "Settlement emits one receipt per counted decision, stops cleanly at cap or budget, and totals each maintainer's payouts"
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

function createRecorder(): { readonly io: CliIo; readonly out: () => string } {
  const stdout: string[] = [];
  return {
    io: {
      writeOut: (text) => {
        stdout.push(text);
      },
      writeErr: () => undefined,
    },
    out: () => stdout.join(""),
  };
}

describe("review-fund flags that do not apply to the subcommand", () => {
  for (const [argv, error] of [
    [["review-fund", "list", "--project", "demo", "--fund", "pilot-fund", "--json"], "--fund only takes effect with report or receipt."],
    [["review-fund", "list", "--project", "demo", "--month", "garbage", "--json"], "--month only takes effect with report or receipt."],
    [["review-fund", "list", "--project", "demo", "--sequence", "garbage", "--json"], "--sequence only takes effect with receipt."],
    [
      ["review-fund", "report", "--project", "demo", "--fund", "pilot-fund", "--month", "2026-12", "--sequence", "1", "--json"],
      "--sequence only takes effect with receipt.",
    ],
  ] as const) {
    test(`"${argv.join(" ")}" refuses with exit code 2 before any read`, async () => {
      const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-review-fund-flags-"));
      try {
        fs.writeFileSync(path.join(scratch, "package.json"), JSON.stringify({ name: "probe-root" }));
        const rec = createRecorder();
        expect(await runCli({ argv: [...argv], commands, rootDir: scratch, cwd: scratch, io: rec.io })).toBe(2);
        expect(JSON.parse(rec.out()) as unknown).toEqual({ ok: false, command: "review-fund", error });
      } finally {
        fs.rmSync(scratch, { recursive: true, force: true });
      }
    });
  }
});
