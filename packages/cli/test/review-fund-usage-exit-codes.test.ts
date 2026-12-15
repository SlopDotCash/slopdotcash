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

describe("review-fund usage errors", () => {
  for (const [argv, error] of [
    [["review-fund", "list", "--project", "Bad Slug", "--json"], 'Invalid project id "Bad Slug".'],
    [["review-fund", "report", "--project", "demo", "--fund", "Bad Fund", "--month", "2026-12", "--json"], 'Invalid review fund id "Bad Fund".'],
    [["review-fund", "report", "--project", "demo", "--fund", "pilot-fund", "--month", "2026-13", "--json"], 'Invalid month "2026-13". Pass --month as a month written YYYY-MM.'],
    [["review-fund", "receipt", "--project", "demo", "--fund", "pilot-fund", "--month", "2026-2", "--sequence", "1", "--json"], 'Invalid month "2026-2". Pass --month as a month written YYYY-MM.'],
    [["review-fund", "list", "--project", "demo", "--fund", "pilot-fund", "--url", "http://127.0.0.1:9", "--json"], "--fund does not take effect with list."],
    [["review-fund", "list", "--project", "demo", "--month", "2026-12", "--url", "http://127.0.0.1:9", "--json"], "--month does not take effect with list."],
    [["review-fund", "list", "--project", "demo", "--sequence", "1", "--url", "http://127.0.0.1:9", "--json"], "--sequence does not take effect with list."],
    [["review-fund", "report", "--project", "demo", "--fund", "pilot-fund", "--month", "2026-12", "--sequence", "1", "--url", "http://127.0.0.1:9", "--json"], "--sequence does not take effect with report."],
  ] as const) {
    test(`"${argv.join(" ")}" refuses with exit code 2 before any read`, async () => {
      const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-review-fund-"));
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
