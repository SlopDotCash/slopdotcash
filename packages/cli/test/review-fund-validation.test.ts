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

  test("refuses --project, --fund, and --month values outside the kernel's grammar with exit code 2 before hitting the network", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const longSlug = "a".repeat(65);
    try {
      for (const [argv, expectedError] of [
        [["review-fund", "list", "--project", "../other", "--json"], 'Invalid project id "../other"'],
        [["review-fund", "list", "--project", "Demo", "--json"], 'Invalid project id "Demo"'],
        [["review-fund", "list", "--project", "a..b", "--json"], 'Invalid project id "a..b"'],
        [["review-fund", "list", "--project", longSlug, "--json"], `Invalid project id "${longSlug}"`],
        [["review-fund", "report", "--project", "demo", "--fund", "a/b", "--month", "2026-12", "--json"], 'Invalid review fund id "a/b"'],
        [["review-fund", "report", "--project", "demo", "--fund", "a_b", "--month", "2026-12", "--json"], 'Invalid review fund id "a_b"'],
        [["review-fund", "report", "--project", "demo", "--fund", "fund-1", "--month", "2026-13", "--json"], 'Invalid month "2026-13"'],
        [["review-fund", "report", "--project", "demo", "--fund", "fund-1", "--month", "1999-12", "--json"], 'Invalid month "1999-12"'],
        [["review-fund", "receipt", "--project", "demo", "--fund", "fund-1", "--month", "../2026-12", "--sequence", "1", "--json"], 'Invalid month "../2026-12"'],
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
