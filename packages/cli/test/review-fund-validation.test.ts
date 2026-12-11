import { describe, expect, test, vi } from "vitest";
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

describe('review-fund positional and flag validation (spec/settlement/reviewFund.md, "Story: Pay a flat fee for each qualifying review decision")', () => {
  test("refuses unexpected positional arguments with exit code 2 before hitting the network", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    try {
      const rec = createRecorder();
      const code = await runCli({
        argv: ["review-fund", "list", "extra", "--project", "demo", "--json"],
        commands,
        rootDir: process.cwd(),
        cwd: process.cwd(),
        io: rec.io,
      });
      expect(code).toBe(2);
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(JSON.parse(rec.out()) as unknown).toEqual({
        ok: false,
        command: "review-fund",
        error: 'Unexpected positional argument "extra".',
      });
    } finally {
      fetchSpy.mockRestore();
    }
  });

  test("refuses malformed --project, --fund, and --month values with exit code 2 before hitting the network", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    try {
      for (const [argv, expectedError] of [
        [["review-fund", "list", "--project", "../other", "--json"], 'Invalid --project "../other".'],
        [["review-fund", "report", "--project", "demo", "--fund", "a/b", "--month", "2026-12", "--json"], 'Invalid --fund "a/b".'],
        [["review-fund", "report", "--project", "demo", "--fund", "fund-1", "--month", "2026-13", "--json"], "Pass --month as YYYY-MM."],
        [["review-fund", "receipt", "--project", "demo", "--fund", "fund-1", "--month", "../2026-12", "--sequence", "1", "--json"], "Pass --month as YYYY-MM."],
      ] as const) {
        const rec = createRecorder();
        const code = await runCli({
          argv: [...argv],
          commands,
          rootDir: process.cwd(),
          cwd: process.cwd(),
          io: rec.io,
        });
        expect(code).toBe(2);
        expect(JSON.parse(rec.out()) as unknown).toEqual({
          ok: false,
          command: "review-fund",
          error: expectedError,
        });
      }
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
