import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

async function run(argv: readonly string[]): Promise<{ readonly code: number; readonly err: string }> {
  const stderr: string[] = [];
  const io: CliIo = {
    writeOut: () => undefined,
    writeErr: (text) => {
      stderr.push(text);
    },
  };
  const code = await runCli({ argv, commands, rootDir: process.cwd(), cwd: process.cwd(), io });
  return { code, err: stderr.join("") };
}

describe("treasury-report month flag", () => {
  test("a padded --month names the month it pads, like review-fund", async () => {
    const accepted = await run(["treasury-report", "--month", " 2026-12 ", "--registry", "no-such-registry.json"]);
    expect(accepted.code).toBe(2);
    expect(accepted.err).toContain('--registry path "no-such-registry.json" was not found.');
    expect(accepted.err).not.toContain("Pass --month");

    const refused = await run(["treasury-report", "--month", " 2026-13 "]);
    expect(refused.code).toBe(2);
    expect(refused.err).toContain("Pass --month as a month written YYYY-MM.");
  });
});
