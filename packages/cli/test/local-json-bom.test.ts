import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { readLocalFile } from "../src/commands/seasonTable.ts";

describe("local JSON files saved with a byte order mark", () => {
  test('reads a BOM-prefixed local seasons, leaderboard, or registry file as the JSON its remote counterpart serves (spec/points/seasons.md, "Story: Rank a season by accepted-work Points"; spec/settlement/treasuryPools.md, "Story: Fund sponsored pools from the treasury under seven rules")', () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-local-bom-"));
    try {
      const payload = { schemaVersion: "1", seasons: [] };
      fs.writeFileSync(path.join(scratch, "seasons.json"), `\uFEFF${JSON.stringify(payload)}`);
      const read = readLocalFile(scratch, "--seasons", "seasons.json", 1024);
      expect(read).toEqual({ ok: true, text: JSON.stringify(payload) });
      if (read.ok) {
        expect(JSON.parse(read.text) as unknown).toEqual(payload);
      }
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

  test('keeps a byte order mark that is not at the start of a local JSON file (spec/points/seasons.md, "Story: Rank a season by accepted-work Points")', () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-local-bom-"));
    try {
      const text = '{"theme":"\uFEFFShip"}';
      fs.writeFileSync(path.join(scratch, "seasons.json"), text);
      expect(readLocalFile(scratch, "--seasons", "seasons.json", 1024)).toEqual({ ok: true, text });
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
