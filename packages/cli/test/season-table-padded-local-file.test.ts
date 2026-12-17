import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { readLocalFile } from "../src/commands/seasonTable.ts";

describe("readLocalFile padded path", () => {
  test("reads the local file a padded --seasons path names", () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-local-padded-"));
    try {
      fs.writeFileSync(path.join(scratch, "seasons.json"), "{\"seasons\":[]}\n");
      expect(readLocalFile(scratch, "--seasons", " seasons.json ", 1024)).toEqual({ ok: true, text: "{\"seasons\":[]}\n" });
      expect(readLocalFile(scratch, "--leaderboard", " seasons.json ", 1024).ok).toBe(true);
      expect(readLocalFile(scratch, "--registry", " seasons.json ", 1024).ok).toBe(true);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
