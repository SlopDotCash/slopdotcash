import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { readLocalFile } from "../src/commands/seasonTable.ts";

describe("readLocalFile UTF-8 handling", () => {
  test("rejects bytes that are not valid UTF-8 instead of substituting U+FFFD", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-utf8-"));
    try {
      const bad = path.join(dir, "seasons.json");
      fs.writeFileSync(bad, Buffer.from([0x7b, 0x22, 0x61, 0x22, 0x3a, 0x22, 0xff, 0x22, 0x7d]));
      expect(readLocalFile(dir, "--seasons", "seasons.json", 1024)).toEqual({
        ok: false,
        message: '--seasons path "seasons.json" is not valid UTF-8.',
        exitCode: 2,
      });

      const good = path.join(dir, "leaderboard.json");
      fs.writeFileSync(good, '{"name":"caf\u00e9"}', "utf8");
      expect(readLocalFile(dir, "--leaderboard", "leaderboard.json", 1024)).toEqual({
        ok: true,
        text: '{"name":"caf\u00e9"}',
      });
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
