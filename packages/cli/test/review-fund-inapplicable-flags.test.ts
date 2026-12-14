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

describe("review-fund inapplicable flags", () => {
  for (const [argv, error] of [
    [["review-fund", "list", "--project", "demo", "--fund", "pilot-fund", "--json"], "--fund does not apply to review-fund list."],
    [["review-fund", "list", "--project", "demo", "--month", "2026-12", "--json"], "--month does not apply to review-fund list."],
    [["review-fund", "list", "--project", "demo", "--sequence", "1", "--json"], "--sequence does not apply to review-fund list."],
    [
      ["review-fund", "report", "--project", "demo", "--fund", "pilot-fund", "--month", "2026-12", "--sequence", "abc", "--json"],
      "--sequence does not apply to review-fund report.",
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
