import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

function createRecorder(): { readonly io: CliIo; readonly out: () => string } {
  const stdout: string[] = [];
  return {
    io: { writeOut: (text) => { stdout.push(text); }, writeErr: () => undefined },
    out: () => stdout.join(""),
  };
}

describe("qa padded flags", () => {
  test("selects the story and branch a padded --story and --branch name", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-qa-padded-"));
    try {
      const rec = createRecorder();
      expect(
        await runCli({
          argv: ["qa", "plan", "--story", "  checkout  ", "--branch", "  feat/checkout  ", "--json"],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: rec.io,
        }),
      ).toBe(0);
      expect(rec.out()).toContain("--story=checkout");
      expect(rec.out()).toContain("--branch=feat/checkout");
      expect(rec.out()).not.toContain("--story=  checkout");
      expect(rec.out()).not.toContain("--branch=  feat/checkout");
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
